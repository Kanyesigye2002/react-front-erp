import type { OnlineOrder, OnlineOrderItem } from 'src/api/firestore/online-orders';

import { getOrderArrivalIso } from './kitchen-kds-domain';

// ----------------------------------------------------------------------

export type PosDisplayMode = 'kitchen' | 'pickup' | 'delivery';

export type KitchenStationEntryMode = 'all' | 'categories' | 'handoff_only';

export type KitchenStationConfig = {
  id: string;
  name: string;
  color: string;
  entryMode: KitchenStationEntryMode;
  categoryNames: string[];
  nextStationId: string | null;
  active: boolean;
  sortOrder: number;
};

export type KitchenStationOrderProgress = {
  status: 'pending' | 'done';
  doneAt?: string;
  checkedItemKeys?: string[];
};

export type KitchenStationOrderItem = {
  item: OnlineOrderItem;
  originalIndex: number;
};

export type StationCompletionPlan = {
  nextProgress: Record<string, KitchenStationOrderProgress>;
  shouldMarkOrderReady: boolean;
  nextStationName: string | null;
};

export const DEFAULT_KITCHEN_STATION: KitchenStationConfig = {
  id: 'default',
  name: 'Cozinha',
  color: '#FF9800',
  entryMode: 'all',
  categoryNames: [],
  nextStationId: null,
  active: true,
  sortOrder: 0,
};

// ----------------------------------------------------------------------

function normalizeCategory(value?: string): string {
  return String(value || '')
    .trim()
    .toLowerCase();
}

export function getEffectiveKitchenStations(
  configured?: KitchenStationConfig[] | null
): KitchenStationConfig[] {
  const active = (configured || [])
    .filter((s) => s && s.active !== false && String(s.name || '').trim().length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'));

  if (active.length === 0) {
    return [DEFAULT_KITCHEN_STATION];
  }
  return active;
}

export function validateKitchenStations(
  stations: KitchenStationConfig[]
): { valid: boolean; error?: string } {
  const byId = new Map<string, KitchenStationConfig>();
  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    if (!st.id.trim() || !st.name.trim()) {
      return { valid: false, error: 'Todas as praças precisam de nome.' };
    }
    byId.set(st.id, st);
  }

  for (let i = 0; i < stations.length; i += 1) {
    const st = stations[i];
    if (st.active) {
      if (st.nextStationId) {
        if (st.nextStationId === st.id) {
          return { valid: false, error: `A praça "${st.name}" não pode apontar para si mesma.` };
        }
        const target = byId.get(st.nextStationId);
        if (!target || !target.active) {
          return {
            valid: false,
            error: `A praça destino de "${st.name}" não existe ou está inativa.`,
          };
        }
      }

      const visited = new Set<string>([st.id]);
      let cursor = st.nextStationId;
      while (cursor) {
        if (visited.has(cursor)) {
          return {
            valid: false,
            error: `Ciclo detectado no roteamento a partir da praça "${st.name}".`,
          };
        }
        visited.add(cursor);
        cursor = byId.get(cursor)?.nextStationId ?? null;
      }
    }
  }

  return { valid: true };
}

export function resolveOrderStationItems(
  order: OnlineOrder,
  station: KitchenStationConfig,
  productCategoryById: Record<string, string>
): KitchenStationOrderItem[] {
  const allItems = (order.items || []).map((item, originalIndex) => ({ item, originalIndex }));
  if (station.entryMode === 'all' || station.entryMode === 'handoff_only') {
    return allItems;
  }

  const allowed = new Set((station.categoryNames || []).map(normalizeCategory).filter(Boolean));
  if (allowed.size === 0) return allItems;

  return allItems.filter(({ item }) => {
    const cat = normalizeCategory(productCategoryById[item.productId]);
    return cat.length > 0 && allowed.has(cat);
  });
}

export function getApplicableStationsForOrder(
  order: OnlineOrder,
  stations: KitchenStationConfig[],
  productCategoryById: Record<string, string>
): KitchenStationConfig[] {
  const activeStations = getEffectiveKitchenStations(stations);
  const byId = new Map(activeStations.map((s) => [s.id, s]));

  const entryCandidates = activeStations.filter((s) => s.entryMode !== 'handoff_only');
  const matchedEntry = entryCandidates.filter(
    (s) => resolveOrderStationItems(order, s, productCategoryById).length > 0
  );

  const effectiveEntry =
    matchedEntry.length > 0
      ? matchedEntry
      : entryCandidates.length > 0
        ? [entryCandidates[0]]
        : [activeStations[0]];

  const applicableMap = new Map<string, KitchenStationConfig>();
  const queue = [...effectiveEntry];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (!applicableMap.has(current.id)) {
      applicableMap.set(current.id, current);
      if (current.nextStationId && byId.has(current.nextStationId)) {
        queue.push(byId.get(current.nextStationId)!);
      }
    }
  }

  return Array.from(applicableMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function isOrderVisibleInStation(
  order: OnlineOrder,
  station: KitchenStationConfig,
  stations: KitchenStationConfig[],
  productCategoryById: Record<string, string>
): boolean {
  if (order.status === 'rejected' || order.status === 'cancelled') return false;
  if (order.fulfillmentStatus !== 'accepted' && order.fulfillmentStatus !== 'preparing') {
    return false;
  }

  const progress = order.kitchenStationProgress || {};
  if (progress[station.id]?.status === 'done') return false;

  const applicable = getApplicableStationsForOrder(order, stations, productCategoryById);
  if (!applicable.some((s) => s.id === station.id)) return false;

  const upstreamStations = applicable.filter((s) => s.nextStationId === station.id);
  if (upstreamStations.length > 0) {
    const allUpstreamDone = upstreamStations.every((up) => progress[up.id]?.status === 'done');
    if (!allUpstreamDone) return false;
  }

  return true;
}

export function filterOrdersForStation(
  orders: OnlineOrder[],
  station: KitchenStationConfig,
  stations: KitchenStationConfig[],
  productCategoryById: Record<string, string>
): OnlineOrder[] {
  return orders
    .filter((order) => isOrderVisibleInStation(order, station, stations, productCategoryById))
    .sort((a, b) => {
      const timeA = Date.parse(getOrderArrivalIso(a)) || 0;
      const timeB = Date.parse(getOrderArrivalIso(b)) || 0;
      return timeA - timeB;
    });
}

export function computeStationCompletionPlan(
  order: OnlineOrder,
  stationId: string,
  stations: KitchenStationConfig[],
  productCategoryById: Record<string, string>,
  nowIso: string = new Date().toISOString()
): StationCompletionPlan {
  const activeStations = getEffectiveKitchenStations(stations);
  const currentStation = activeStations.find((s) => s.id === stationId);
  const existing = order.kitchenStationProgress || {};

  const nextProgress: Record<string, KitchenStationOrderProgress> = {
    ...existing,
    [stationId]: {
      ...existing[stationId],
      status: 'done',
      doneAt: nowIso,
    },
  };

  const applicable = getApplicableStationsForOrder(order, activeStations, productCategoryById);
  const shouldMarkOrderReady = applicable.every((s) => nextProgress[s.id]?.status === 'done');

  const nextStation = currentStation?.nextStationId
    ? activeStations.find((s) => s.id === currentStation.nextStationId) || null
    : null;

  return {
    nextProgress,
    shouldMarkOrderReady,
    nextStationName: nextStation?.name ?? null,
  };
}

export function filterPickupDisplayOrders(orders: OnlineOrder[]): {
  preparing: OnlineOrder[];
  ready: OnlineOrder[];
} {
  const activePickup = orders.filter(
    (o) => o.deliveryType === 'pickup' && o.status !== 'rejected' && o.status !== 'cancelled'
  );

  const preparing = activePickup
    .filter((o) => o.fulfillmentStatus === 'accepted' || o.fulfillmentStatus === 'preparing')
    .sort(
      (a, b) => (Date.parse(getOrderArrivalIso(a)) || 0) - (Date.parse(getOrderArrivalIso(b)) || 0)
    );

  const ready = activePickup
    .filter((o) => o.fulfillmentStatus === 'ready')
    .sort(
      (a, b) =>
        (Date.parse(b.readyAt || b.updatedAt || '') || 0) -
        (Date.parse(a.readyAt || a.updatedAt || '') || 0)
    );

  return { preparing, ready };
}

export function filterDeliveryDisplayOrders(orders: OnlineOrder[]): {
  preparing: OnlineOrder[];
  ready: OnlineOrder[];
  outForDelivery: OnlineOrder[];
} {
  const activeDelivery = orders.filter(
    (o) => o.deliveryType === 'delivery' && o.status !== 'rejected' && o.status !== 'cancelled'
  );

  const preparing = activeDelivery
    .filter((o) => o.fulfillmentStatus === 'accepted' || o.fulfillmentStatus === 'preparing')
    .sort(
      (a, b) => (Date.parse(getOrderArrivalIso(a)) || 0) - (Date.parse(getOrderArrivalIso(b)) || 0)
    );

  const ready = activeDelivery
    .filter((o) => o.fulfillmentStatus === 'ready')
    .sort(
      (a, b) =>
        (Date.parse(a.readyAt || a.updatedAt || '') || 0) -
        (Date.parse(b.readyAt || b.updatedAt || '') || 0)
    );

  const outForDelivery = activeDelivery
    .filter((o) => o.fulfillmentStatus === 'out_for_delivery')
    .sort(
      (a, b) =>
        (Date.parse(b.dispatchedAt || b.updatedAt || '') || 0) -
        (Date.parse(a.dispatchedAt || a.updatedAt || '') || 0)
    );

  return { preparing, ready, outForDelivery };
}

export function detectNewlyEnteredIds(
  prevIds: Set<string> | null,
  currentIds: string[]
): string[] {
  if (prevIds === null) return [];
  return currentIds.filter((id) => !prevIds.has(id));
}
