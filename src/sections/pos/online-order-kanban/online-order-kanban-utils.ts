import type { OnlineOrder, OnlineOrderFulfillmentStatus } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

export type KanbanColumnId = 'pending' | 'preparing' | 'ready' | 'out_for_delivery';

export type KanbanPeriodFilter = 'today' | 'scheduled';

export type SlaSeverity = 'normal' | 'warning' | 'overdue';

export type KanbanColumnDef = {
  id: KanbanColumnId;
  color: 'error' | 'warning' | 'info' | 'success';
  icon: string;
};

export const KANBAN_COLUMNS: KanbanColumnDef[] = [
  { id: 'pending', color: 'error', icon: 'solar:bell-bing-bold-duotone' },
  { id: 'preparing', color: 'warning', icon: 'solar:fire-bold-duotone' },
  { id: 'ready', color: 'info', icon: 'solar:check-circle-bold-duotone' },
  { id: 'out_for_delivery', color: 'success', icon: 'solar:scooter-bold-duotone' },
];

export const KANBAN_COLUMN_IDS: KanbanColumnId[] = KANBAN_COLUMNS.map((c) => c.id);

export type TransitionPlan =
  | {
      allowed: false;
      reason: 'same_column' | 'cannot_revert_to_pending' | 'must_accept_first' | 'inactive_order';
    }
  | { allowed: true; action: 'accept' }
  | { allowed: true; action: 'update_status'; target: Exclude<KanbanColumnId, 'pending'> };

// ----------------------------------------------------------------------

export function isKanbanColumnId(value: string): value is KanbanColumnId {
  return KANBAN_COLUMN_IDS.includes(value as KanbanColumnId);
}

export function getOrderColumnId(order: OnlineOrder): KanbanColumnId | null {
  if (
    order.status === 'rejected' ||
    order.status === 'cancelled' ||
    order.fulfillmentStatus === 'delivered'
  ) {
    return null;
  }
  if (order.status === 'pending') {
    return 'pending';
  }
  const f = order.fulfillmentStatus;
  // Legacy fulfillmentStatus 'accepted' maps into preparing (no Aceito stage).
  if (f === 'accepted' || f === 'preparing') {
    return 'preparing';
  }
  if (f === 'ready' || f === 'out_for_delivery') {
    return f;
  }
  return 'preparing';
}

export function isOrderActive(order: OnlineOrder): boolean {
  return (
    order.status === 'pending' ||
    (order.status === 'accepted' && order.fulfillmentStatus !== 'delivered')
  );
}

/**
 * Resolve se uma transição de arrastar/soltar entre colunas é permitida
 * e qual ação de backend deve ser disparada.
 */
export function resolveKanbanTransition(
  order: OnlineOrder,
  targetColumn: KanbanColumnId
): TransitionPlan {
  const currentColumn = getOrderColumnId(order);
  if (!currentColumn) {
    return { allowed: false, reason: 'inactive_order' };
  }
  if (currentColumn === targetColumn) {
    return { allowed: false, reason: 'same_column' };
  }
  if (targetColumn === 'pending') {
    return { allowed: false, reason: 'cannot_revert_to_pending' };
  }
  if (currentColumn === 'pending') {
    if (targetColumn === 'preparing') {
      return { allowed: true, action: 'accept' };
    }
    return { allowed: false, reason: 'must_accept_first' };
  }
  return {
    allowed: true,
    action: 'update_status',
    target: targetColumn,
  };
}

export function getNextKanbanStatus(
  order: OnlineOrder,
  columnId: KanbanColumnId
): 'preparing' | 'ready' | 'out_for_delivery' | 'delivered' | null {
  switch (columnId) {
    case 'pending':
      return 'preparing';
    case 'preparing':
      return 'ready';
    case 'ready':
      return order.deliveryType === 'delivery' ? 'out_for_delivery' : 'delivered';
    case 'out_for_delivery':
      return 'delivered';
    default:
      return null;
  }
}

export function formatScheduledForLabel(
  scheduledFor?: string,
  now: Date = new Date(),
  todayLabel = 'Hoje'
): string | null {
  if (!scheduledFor) return null;
  const date = new Date(scheduledFor);
  if (Number.isNaN(date.getTime())) return null;

  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');

  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    return `${todayLabel} ${hh}:${mm}`;
  }

  const dd = String(date.getDate()).padStart(2, '0');
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
}

export function isScheduledFutureOrder(order: OnlineOrder, now: Date = new Date()): boolean {
  if (!order.scheduledFor) return false;
  const scheduledMs = Date.parse(order.scheduledFor);
  if (Number.isNaN(scheduledMs)) return false;
  return scheduledMs > now.getTime();
}

/**
 * Filtra pedidos ativos por período no Kanban ('today' | 'scheduled').
 */
export function filterOrdersByKanbanPeriod(
  orders: OnlineOrder[],
  period: KanbanPeriodFilter,
  now: Date = new Date()
): OnlineOrder[] {
  return orders.filter((order) => {
    if (!isOrderActive(order)) return false;
    const isFutureScheduled = isScheduledFutureOrder(order, now);
    return period === 'scheduled' ? isFutureScheduled : !isFutureScheduled;
  });
}

export function groupOrdersByColumn(
  orders: OnlineOrder[],
  optimisticMap?: Record<string, OnlineOrderFulfillmentStatus>
): Record<KanbanColumnId, OnlineOrder[]> {
  const grouped: Record<KanbanColumnId, OnlineOrder[]> = {
    pending: [],
    preparing: [],
    ready: [],
    out_for_delivery: [],
  };

  orders.forEach((order) => {
    const overridden = optimisticMap?.[order.id];
    const effectiveOrder: OnlineOrder = overridden
      ? {
          ...order,
          status: overridden === 'pending' ? 'pending' : 'accepted',
          fulfillmentStatus: overridden,
        }
      : order;

    const colId = getOrderColumnId(effectiveOrder);
    if (colId) {
      grouped[colId].push(effectiveOrder);
    }
  });

  // Todas as colunas ativas priorizam FIFO (mais antigos no topo para não atrasar).
  KANBAN_COLUMN_IDS.forEach((col) => {
    grouped[col].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  });

  return grouped;
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  if (safe < 60) {
    return `${safe} min`;
  }
  const hours = Math.floor(safe / 60);
  const rem = safe % 60;
  return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
}

export function getOrderSlaInfo(
  order: OnlineOrder,
  estimatedMinutes: number = 40,
  nowMs: number = Date.now()
): { elapsedMinutes: number; severity: SlaSeverity; label: string; isFinished: boolean } {
  const createdMs = Date.parse(order.createdAt || '');
  const isFinished =
    order.fulfillmentStatus === 'delivered' ||
    order.status === 'rejected' ||
    order.status === 'cancelled';

  if (Number.isNaN(createdMs)) {
    return { elapsedMinutes: 0, severity: 'normal', label: '0 min', isFinished };
  }

  let referenceMs = nowMs;
  if (isFinished) {
    const endIso =
      order.fulfillmentStatus === 'delivered'
        ? order.deliveredAt || order.updatedAt
        : order.rejectedAt || order.updatedAt;
    const parsedEnd = Date.parse(endIso || '');
    referenceMs = Number.isNaN(parsedEnd) ? createdMs : parsedEnd;
  }

  const diffMin = Math.max(0, Math.floor((referenceMs - createdMs) / 60000));
  const safeEstimated = Math.max(5, estimatedMinutes || 40);
  const label = formatDurationMinutes(diffMin);

  if (isFinished) {
    return { elapsedMinutes: diffMin, severity: 'normal', label, isFinished: true };
  }

  let severity: SlaSeverity = 'normal';
  if (diffMin >= safeEstimated) {
    severity = 'overdue';
  } else if (diffMin >= Math.floor(safeEstimated * 0.7)) {
    severity = 'warning';
  }

  return { elapsedMinutes: diffMin, severity, label, isFinished: false };
}

export type OrderJourneyStepKey =
  | 'created'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'dispatched'
  | 'delivered'
  | 'rejected';

export type OrderJourneyEntry = {
  key: OrderJourneyStepKey;
  timestamp: string;
  deltaMinutes?: number;
  deltaLabel?: string;
};

export function buildOrderJourney(order: OnlineOrder): OrderJourneyEntry[] {
  const rawEntries: Array<{ key: OrderJourneyStepKey; timestamp?: string }> = [
    { key: 'created', timestamp: order.createdAt },
    { key: 'accepted', timestamp: order.acceptedAt },
    { key: 'preparing', timestamp: order.preparingAt },
    { key: 'ready', timestamp: order.readyAt },
    { key: 'dispatched', timestamp: order.dispatchedAt },
  ];

  if (order.fulfillmentStatus === 'delivered') {
    rawEntries.push({ key: 'delivered', timestamp: order.deliveredAt || order.updatedAt });
  } else if (order.status === 'rejected' || order.status === 'cancelled') {
    rawEntries.push({ key: 'rejected', timestamp: order.rejectedAt || order.updatedAt });
  }

  const valid = rawEntries.filter(
    (entry): entry is { key: OrderJourneyStepKey; timestamp: string } =>
      Boolean(entry.timestamp) && !Number.isNaN(Date.parse(entry.timestamp!))
  );

  return valid.map((entry, idx) => {
    if (idx === 0) {
      return { key: entry.key, timestamp: entry.timestamp };
    }
    const prevMs = Date.parse(valid[idx - 1].timestamp);
    const currMs = Date.parse(entry.timestamp);
    const deltaMinutes = Math.max(0, Math.floor((currMs - prevMs) / 60000));
    return {
      key: entry.key,
      timestamp: entry.timestamp,
      deltaMinutes,
      deltaLabel: `+${formatDurationMinutes(deltaMinutes)}`,
    };
  });
}

export function buildWhatsappPhoneUrl(phone: string, text?: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.startsWith('55') && digits.length >= 12 ? digits : `55${digits}`;
  const query = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${full}${query}`;
}
