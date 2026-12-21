import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { it, expect, describe } from 'vitest';

import {
  KANBAN_COLUMNS,
  getOrderSlaInfo,
  getOrderColumnId,
  KANBAN_COLUMN_IDS,
  buildOrderJourney,
  getNextKanbanStatus,
  groupOrdersByColumn,
  buildWhatsappPhoneUrl,
  isScheduledFutureOrder,
  resolveKanbanTransition,
  filterOrdersByKanbanPeriod,
} from './online-order-kanban-utils';

// ----------------------------------------------------------------------

function makeOrder(overrides: Partial<OnlineOrder> = {}): OnlineOrder {
  return {
    id: 'ord-1',
    code: 'OL-20261121-ABCD',
    status: 'pending',
    fulfillmentStatus: 'pending',
    customerName: 'Maria Silva',
    customerPhone: '(11) 99999-1234',
    deliveryType: 'delivery',
    deliveryFee: 5,
    paymentMethod: 'pix',
    paymentChannel: 'online',
    paymentStatus: 'awaiting_confirmation',
    items: [
      {
        productId: 'p1',
        productName: 'Açaí 500ml',
        productSku: 'AC-500',
        unit: 'un',
        qty: 2,
        unitPrice: 20,
        lineTotal: 40,
      },
    ],
    subtotal: 40,
    total: 45,
    createdAt: '2026-11-21T12:00:00.000Z',
    updatedAt: '2026-11-21T12:00:00.000Z',
    ...overrides,
  };
}

describe('online-order-kanban-utils', () => {
  describe('KANBAN_COLUMNS & KANBAN_COLUMN_IDS', () => {
    it('defines the 4 active columns in order', () => {
      expect(KANBAN_COLUMN_IDS).toEqual(['pending', 'preparing', 'ready', 'out_for_delivery']);
      expect(KANBAN_COLUMNS).toEqual([
        { id: 'pending', color: 'error', icon: 'solar:bell-bing-bold-duotone' },
        { id: 'preparing', color: 'warning', icon: 'solar:fire-bold-duotone' },
        { id: 'ready', color: 'info', icon: 'solar:check-circle-bold-duotone' },
        { id: 'out_for_delivery', color: 'success', icon: 'solar:scooter-bold-duotone' },
      ]);
    });
  });

  describe('getOrderColumnId', () => {
    it('returns null for rejected, cancelled, and delivered orders', () => {
      expect(getOrderColumnId(makeOrder({ status: 'rejected', fulfillmentStatus: 'rejected' }))).toBeNull();
      expect(getOrderColumnId(makeOrder({ status: 'cancelled', fulfillmentStatus: 'cancelled' }))).toBeNull();
      expect(getOrderColumnId(makeOrder({ status: 'accepted', fulfillmentStatus: 'delivered' }))).toBeNull();
    });

    it('maps active orders to the 4 active columns', () => {
      expect(getOrderColumnId(makeOrder({ status: 'pending', fulfillmentStatus: 'pending' }))).toBe('pending');
      expect(getOrderColumnId(makeOrder({ status: 'accepted', fulfillmentStatus: 'accepted' }))).toBe('preparing');
      expect(getOrderColumnId(makeOrder({ status: 'accepted', fulfillmentStatus: 'preparing' }))).toBe('preparing');
      expect(getOrderColumnId(makeOrder({ status: 'accepted', fulfillmentStatus: 'ready' }))).toBe('ready');
      expect(getOrderColumnId(makeOrder({ status: 'accepted', fulfillmentStatus: 'out_for_delivery' }))).toBe(
        'out_for_delivery'
      );
    });
  });

  describe('resolveKanbanTransition', () => {
    it('allows pending -> preparing via accept action', () => {
      const res = resolveKanbanTransition(makeOrder(), 'preparing');
      expect(res).toEqual({ allowed: true, action: 'accept' });
    });

    it('blocks pending -> ready or out_for_delivery directly', () => {
      expect(resolveKanbanTransition(makeOrder(), 'ready')).toEqual({
        allowed: false,
        reason: 'must_accept_first',
      });
      expect(resolveKanbanTransition(makeOrder(), 'out_for_delivery')).toEqual({
        allowed: false,
        reason: 'must_accept_first',
      });
    });

    it('blocks reverting an accepted order back to pending', () => {
      const accepted = makeOrder({ status: 'accepted', fulfillmentStatus: 'preparing' });
      expect(resolveKanbanTransition(accepted, 'pending')).toEqual({
        allowed: false,
        reason: 'cannot_revert_to_pending',
      });
    });

    it('allows advancing accepted order across preparing, ready, and out_for_delivery', () => {
      const preparing = makeOrder({ status: 'accepted', fulfillmentStatus: 'preparing' });
      expect(resolveKanbanTransition(preparing, 'ready')).toEqual({
        allowed: true,
        action: 'update_status',
        target: 'ready',
      });

      const ready = makeOrder({ status: 'accepted', fulfillmentStatus: 'ready' });
      expect(resolveKanbanTransition(ready, 'out_for_delivery')).toEqual({
        allowed: true,
        action: 'update_status',
        target: 'out_for_delivery',
      });
    });
  });

  describe('getNextKanbanStatus', () => {
    it('returns the next status based on column and deliveryType', () => {
      const deliveryOrder = makeOrder({ deliveryType: 'delivery' });
      const pickupOrder = makeOrder({ deliveryType: 'pickup' });
      const tableOrder = makeOrder({ deliveryType: 'table' });

      expect(getNextKanbanStatus(deliveryOrder, 'pending')).toBe('preparing');
      expect(getNextKanbanStatus(deliveryOrder, 'preparing')).toBe('ready');
      expect(getNextKanbanStatus(deliveryOrder, 'ready')).toBe('out_for_delivery');
      expect(getNextKanbanStatus(pickupOrder, 'ready')).toBe('delivered');
      expect(getNextKanbanStatus(tableOrder, 'ready')).toBe('delivered');
      expect(getNextKanbanStatus(deliveryOrder, 'out_for_delivery')).toBe('delivered');
    });
  });

  describe('isScheduledFutureOrder', () => {
    const now = new Date('2026-12-19T12:00:00.000Z');

    it('returns true only for valid future scheduledFor timestamps', () => {
      expect(
        isScheduledFutureOrder(makeOrder({ scheduledFor: '2026-12-19T14:00:00.000Z' }), now)
      ).toBe(true);
    });

    it('returns false for missing, invalid, past, or equal scheduledFor timestamps', () => {
      expect(isScheduledFutureOrder(makeOrder({ scheduledFor: undefined }), now)).toBe(false);
      expect(isScheduledFutureOrder(makeOrder({ scheduledFor: 'invalid-date' }), now)).toBe(false);
      expect(
        isScheduledFutureOrder(makeOrder({ scheduledFor: '2026-12-19T11:30:00.000Z' }), now)
      ).toBe(false);
      expect(
        isScheduledFutureOrder(makeOrder({ scheduledFor: '2026-12-19T12:00:00.000Z' }), now)
      ).toBe(false);
    });
  });

  describe('filterOrdersByKanbanPeriod', () => {
    it('separates active orders into today and scheduled while excluding inactive orders', () => {
      const now = new Date('2026-12-19T12:00:00.000Z');
      const activeImmediate = makeOrder({
        id: 'active-now',
        status: 'pending',
        fulfillmentStatus: 'pending',
      });
      const activeDueScheduled = makeOrder({
        id: 'active-due',
        status: 'accepted',
        fulfillmentStatus: 'preparing',
        scheduledFor: '2026-12-19T11:45:00.000Z',
      });
      const activeFutureScheduled = makeOrder({
        id: 'active-future',
        status: 'pending',
        fulfillmentStatus: 'pending',
        scheduledFor: '2026-12-19T18:00:00.000Z',
      });
      const deliveredOrder = makeOrder({
        id: 'done',
        status: 'accepted',
        fulfillmentStatus: 'delivered',
      });
      const rejectedScheduled = makeOrder({
        id: 'rej-future',
        status: 'rejected',
        fulfillmentStatus: 'rejected',
        scheduledFor: '2026-12-19T19:00:00.000Z',
      });

      const all = [
        activeImmediate,
        activeDueScheduled,
        activeFutureScheduled,
        deliveredOrder,
        rejectedScheduled,
      ];

      expect(filterOrdersByKanbanPeriod(all, 'today', now).map((o) => o.id)).toEqual([
        'active-now',
        'active-due',
      ]);
      expect(filterOrdersByKanbanPeriod(all, 'scheduled', now).map((o) => o.id)).toEqual([
        'active-future',
      ]);
    });
  });

  describe('groupOrdersByColumn', () => {
    it('groups into 4 active columns sorted FIFO and excludes delivered, rejected, and cancelled', () => {
      const older = makeOrder({ id: 'old', createdAt: '2026-11-21T10:00:00.000Z' });
      const newer = makeOrder({ id: 'new', createdAt: '2026-11-21T11:00:00.000Z' });
      const readyOrder = makeOrder({
        id: 'rdy',
        status: 'accepted',
        fulfillmentStatus: 'ready',
        createdAt: '2026-11-21T10:30:00.000Z',
      });
      const delivered = makeOrder({
        id: 'del',
        status: 'accepted',
        fulfillmentStatus: 'delivered',
      });
      const rejected = makeOrder({ id: 'rej', status: 'rejected', fulfillmentStatus: 'rejected' });
      const cancelled = makeOrder({ id: 'can', status: 'cancelled', fulfillmentStatus: 'cancelled' });

      const grouped = groupOrdersByColumn([newer, older, readyOrder, delivered, rejected, cancelled]);
      expect(Object.keys(grouped)).toEqual(['pending', 'preparing', 'ready', 'out_for_delivery']);
      expect(grouped.pending.map((o) => o.id)).toEqual(['old', 'new']);
      expect(grouped.preparing).toHaveLength(0);
      expect(grouped.ready.map((o) => o.id)).toEqual(['rdy']);
      expect(grouped.out_for_delivery).toHaveLength(0);
    });

    it('applies optimistic status overrides cleanly', () => {
      const pending = makeOrder({ id: 'p1', status: 'pending', fulfillmentStatus: 'pending' });
      const grouped = groupOrdersByColumn([pending], { p1: 'ready' });
      expect(grouped.pending).toHaveLength(0);
      expect(grouped.ready).toHaveLength(1);
      expect(grouped.ready[0].fulfillmentStatus).toBe('ready');
    });
  });

  describe('getOrderSlaInfo', () => {
    it('computes normal, warning and overdue severities against estimatedMinutes', () => {
      const created = '2026-11-21T12:00:00.000Z';
      const baseMs = Date.parse(created);
      const order = makeOrder({ createdAt: created, status: 'accepted', fulfillmentStatus: 'preparing' });

      expect(getOrderSlaInfo(order, 40, baseMs + 10 * 60000).severity).toBe('normal');
      expect(getOrderSlaInfo(order, 40, baseMs + 30 * 60000).severity).toBe('warning');
      expect(getOrderSlaInfo(order, 40, baseMs + 45 * 60000).severity).toBe('overdue');
    });

    it('freezes elapsed time when order is delivered instead of ticking with nowMs', () => {
      const created = '2026-11-21T12:00:00.000Z';
      const delivered = '2026-11-21T12:24:00.000Z';
      const baseMs = Date.parse(created);
      const done = makeOrder({
        createdAt: created,
        deliveredAt: delivered,
        updatedAt: delivered,
        status: 'accepted',
        fulfillmentStatus: 'delivered',
      });

      const info = getOrderSlaInfo(done, 40, baseMs + 180 * 60000);
      expect(info.severity).toBe('normal');
      expect(info.isFinished).toBe(true);
      expect(info.elapsedMinutes).toBe(24);
      expect(info.label).toBe('24 min');
    });
  });

  describe('buildOrderJourney', () => {
    it('builds ordered timeline including ready between preparing and dispatched', () => {
      const order = makeOrder({
        status: 'accepted',
        fulfillmentStatus: 'delivered',
        createdAt: '2026-11-21T19:00:00.000Z',
        acceptedAt: '2026-11-21T19:02:00.000Z',
        preparingAt: '2026-11-21T19:05:00.000Z',
        readyAt: '2026-11-21T19:15:00.000Z',
        dispatchedAt: '2026-11-21T19:20:00.000Z',
        deliveredAt: '2026-11-21T19:35:00.000Z',
      });

      const journey = buildOrderJourney(order);
      expect(journey.map((j) => j.key)).toEqual([
        'created',
        'accepted',
        'preparing',
        'ready',
        'dispatched',
        'delivered',
      ]);
      expect(journey[1].deltaMinutes).toBe(2);
      expect(journey[2].deltaMinutes).toBe(3);
      expect(journey[3].deltaMinutes).toBe(10);
      expect(journey[4].deltaMinutes).toBe(5);
      expect(journey[5].deltaMinutes).toBe(15);
    });
  });

  describe('buildWhatsappPhoneUrl', () => {
    it('formats Brazilian phone numbers with country code 55', () => {
      expect(buildWhatsappPhoneUrl('(11) 99999-1234')).toBe('https://wa.me/5511999991234');
      expect(buildWhatsappPhoneUrl('123')).toBeNull();
    });
  });
});
