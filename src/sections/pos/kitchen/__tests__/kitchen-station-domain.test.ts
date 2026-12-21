import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { it, expect, describe } from 'vitest';

import {
  detectNewlyEnteredIds,
  filterOrdersForStation,
  validateKitchenStations,
  filterPickupDisplayOrders,
  getEffectiveKitchenStations,
  filterDeliveryDisplayOrders,
  computeStationCompletionPlan,
} from '../kitchen-station-domain';

import type { KitchenStationConfig } from '../kitchen-station-domain';

function makeOrder(overrides: Partial<OnlineOrder> = {}): OnlineOrder {
  return {
    id: 'ord-1',
    code: '042',
    status: 'accepted',
    fulfillmentStatus: 'preparing',
    customerName: 'Maria Silva',
    customerPhone: '11999999999',
    deliveryType: 'pickup',
    deliveryFee: 0,
    paymentMethod: 'pix',
    paymentChannel: 'online',
    paymentStatus: 'confirmed',
    items: [
      {
        productId: 'p-acai',
        productName: 'Açaí 500ml',
        productSku: 'ACAI-500',
        unit: 'un',
        qty: 1,
        unitPrice: 25,
        lineTotal: 25,
      },
      {
        productId: 'p-burger',
        productName: 'X-Burger',
        productSku: 'XBG',
        unit: 'un',
        qty: 1,
        unitPrice: 30,
        lineTotal: 30,
      },
    ],
    subtotal: 55,
    total: 55,
    acceptedAt: '2026-12-19T12:00:00.000Z',
    createdAt: '2026-12-19T11:59:00.000Z',
    updatedAt: '2026-12-19T12:00:00.000Z',
    ...overrides,
  };
}

const CAT_MAP: Record<string, string> = {
  'p-acai': 'Açaí',
  'p-burger': 'Lanches',
};

describe('kitchen-station-domain', () => {
  it('returns default virtual station when none configured', () => {
    const stations = getEffectiveKitchenStations(undefined);
    expect(stations).toHaveLength(1);
    expect(stations[0].id).toBe('default');
    expect(stations[0].entryMode).toBe('all');
    expect(stations[0].nextStationId).toBeNull();
  });

  it('rejects self-reference and cycles in station routing', () => {
    const cyclic: KitchenStationConfig[] = [
      {
        id: 'st-a',
        name: 'A',
        color: '#FF9800',
        entryMode: 'all',
        categoryNames: [],
        nextStationId: 'st-b',
        active: true,
        sortOrder: 0,
      },
      {
        id: 'st-b',
        name: 'B',
        color: '#22C55E',
        entryMode: 'handoff_only',
        categoryNames: [],
        nextStationId: 'st-a',
        active: true,
        sortOrder: 1,
      },
    ];
    expect(validateKitchenStations(cyclic).valid).toBe(false);
  });

  it('routes items by category and gates handoff_only Expedição until upstream stations complete', () => {
    const stations: KitchenStationConfig[] = [
      {
        id: 'st-chapa',
        name: 'Chapa',
        color: '#FF9800',
        entryMode: 'categories',
        categoryNames: ['Lanches'],
        nextStationId: 'st-exp',
        active: true,
        sortOrder: 0,
      },
      {
        id: 'st-acai',
        name: 'Açaí',
        color: '#8B5CF6',
        entryMode: 'categories',
        categoryNames: ['Açaí'],
        nextStationId: 'st-exp',
        active: true,
        sortOrder: 1,
      },
      {
        id: 'st-exp',
        name: 'Expedição',
        color: '#22C55E',
        entryMode: 'handoff_only',
        categoryNames: [],
        nextStationId: null,
        active: true,
        sortOrder: 2,
      },
    ];

    const order = makeOrder();
    expect(filterOrdersForStation([order], stations[0], stations, CAT_MAP)).toHaveLength(1);
    expect(filterOrdersForStation([order], stations[1], stations, CAT_MAP)).toHaveLength(1);
    expect(filterOrdersForStation([order], stations[2], stations, CAT_MAP)).toHaveLength(0);

    const plan1 = computeStationCompletionPlan(
      order,
      'st-chapa',
      stations,
      CAT_MAP,
      '2026-12-19T12:05:00.000Z'
    );
    expect(plan1.shouldMarkOrderReady).toBe(false);
    const afterChapa = makeOrder({ kitchenStationProgress: plan1.nextProgress });
    expect(filterOrdersForStation([afterChapa], stations[2], stations, CAT_MAP)).toHaveLength(0);

    const plan2 = computeStationCompletionPlan(
      afterChapa,
      'st-acai',
      stations,
      CAT_MAP,
      '2026-12-19T12:06:00.000Z'
    );
    expect(plan2.shouldMarkOrderReady).toBe(false);
    const afterAcai = makeOrder({ kitchenStationProgress: plan2.nextProgress });
    expect(filterOrdersForStation([afterAcai], stations[2], stations, CAT_MAP)).toHaveLength(1);

    const plan3 = computeStationCompletionPlan(
      afterAcai,
      'st-exp',
      stations,
      CAT_MAP,
      '2026-12-19T12:07:00.000Z'
    );
    expect(plan3.shouldMarkOrderReady).toBe(true);
  });

  it('falls back uncategorized order to first active non-handoff station so nothing is orphaned', () => {
    const stations: KitchenStationConfig[] = [
      {
        id: 'st-chapa',
        name: 'Chapa',
        color: '#FF9800',
        entryMode: 'categories',
        categoryNames: ['Lanches'],
        nextStationId: null,
        active: true,
        sortOrder: 0,
      },
    ];
    const order = makeOrder({
      items: [
        {
          productId: 'p-unknown',
          productName: 'Água Mineral',
          productSku: 'AGUA',
          unit: 'un',
          qty: 1,
          unitPrice: 5,
          lineTotal: 5,
        },
      ],
    });
    expect(filterOrdersForStation([order], stations[0], stations, CAT_MAP)).toHaveLength(1);
  });

  it('splits pickup and delivery display columns correctly', () => {
    const orders = [
      makeOrder({ id: 'p1', deliveryType: 'pickup', fulfillmentStatus: 'preparing' }),
      makeOrder({
        id: 'p2',
        deliveryType: 'pickup',
        fulfillmentStatus: 'ready',
        readyAt: '2026-12-19T12:10:00.000Z',
      }),
      makeOrder({ id: 'd1', deliveryType: 'delivery', fulfillmentStatus: 'preparing' }),
      makeOrder({
        id: 'd2',
        deliveryType: 'delivery',
        fulfillmentStatus: 'ready',
        readyAt: '2026-12-19T12:08:00.000Z',
      }),
      makeOrder({ id: 'd3', deliveryType: 'delivery', fulfillmentStatus: 'out_for_delivery' }),
    ];

    const pickup = filterPickupDisplayOrders(orders);
    expect(pickup.preparing.map((o) => o.id)).toEqual(['p1']);
    expect(pickup.ready.map((o) => o.id)).toEqual(['p2']);

    const delivery = filterDeliveryDisplayOrders(orders);
    expect(delivery.preparing.map((o) => o.id)).toEqual(['d1']);
    expect(delivery.ready.map((o) => o.id)).toEqual(['d2']);
    expect(delivery.outForDelivery.map((o) => o.id)).toEqual(['d3']);
  });

  it('detects newly entered IDs without false positives on initial snapshot', () => {
    expect(detectNewlyEnteredIds(null, ['a', 'b'])).toEqual([]);
    expect(detectNewlyEnteredIds(new Set(['a', 'b']), ['a', 'b', 'c'])).toEqual(['c']);
    expect(detectNewlyEnteredIds(new Set(['a', 'b']), ['a'])).toEqual([]);
  });
});
