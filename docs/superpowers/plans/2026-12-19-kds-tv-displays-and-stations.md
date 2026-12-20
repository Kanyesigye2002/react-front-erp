# KDS TV/Tablet Displays & Praças (Cozinha, Retirada e Entregadores) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build chromeless authenticated TV/tablet display screens (`/pos/display`) for Kitchen Stations (Praças), Pickup/Counter (Retirada), and Delivery Drivers (Entregadores), backed by configurable Praças on `enterprises/{enterpriseId}`, per-station progress on `onlineOrders/{id}`, reliable Web Audio alerts, and a launcher in `/dashboard/pos/kitchen`.

**Architecture:** Pure station-routing domain logic lives in `src/sections/pos/kitchen/kitchen-station-domain.ts` (unit-tested with Vitest). Praças are persisted on `enterprises/{enterpriseId}.kitchenStations` via `updateEnterpriseSettings` (no `firestore.rules` changes required), and per-order station progress is stored in `onlineOrders/{id}.kitchenStationProgress`, advancing `fulfillmentStatus` to `'ready'` via `updateOnlineOrderStatusCf` only when all applicable stations finish. A single chromeless route `/pos/display` renders the active mode (`kitchen`, `pickup`, or `delivery`) and persists per-device preferences in `localStorage`.

**Tech Stack:** React 18, TypeScript (strict), MUI 5, Firebase Firestore + Cloud Functions (`updateOnlineOrderStatusCf`), Web Audio API + Web Speech API, Vitest, ESLint (`perfectionist/sort-imports`, `--max-warnings=0`).

## Global Constraints

- Auth: Firebase only (`AuthGuard` + `ClaimsGuard` + `PermissionGuard('pos')`). No unauthenticated TV links.
- No `firestore.rules` changes or new subcollections.
- Code quality gate before every commit touching `.ts`/`.tsx`:
  1. `./node_modules/.bin/eslint --fix <changed_files>`
  2. `./node_modules/.bin/eslint --max-warnings=0 <changed_files>`
  3. `./node_modules/.bin/tsc --noEmit`
- Pickup and Delivery TV boards are strictly read-only (no status mutation buttons).
- Order manager (`/dashboard/pos/online-orders`) continues showing only `Em preparo` (`preparing`) and `Pronto` (`ready`); station transitions happen internally inside `preparing`.

---

### Task 1: Kitchen Station Routing Domain + Unit Tests (TDD)

**Files:**
- Create: `src/sections/pos/kitchen/kitchen-station-domain.ts`
- Create: `src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts`

**Interfaces:**
- Consumes: `OnlineOrder`, `OnlineOrderItem` from `src/api/firestore/online-orders`; `getOrderArrivalIso` from `src/sections/pos/kitchen/kitchen-kds-domain`.
- Produces:
  - Types: `KitchenStationEntryMode`, `KitchenStationConfig`, `KitchenStationOrderProgress`, `KitchenStationOrderItem`, `StationCompletionPlan`, `PosDisplayMode`.
  - Functions: `DEFAULT_KITCHEN_STATION`, `getEffectiveKitchenStations`, `validateKitchenStations`, `resolveOrderStationItems`, `getApplicableStationsForOrder`, `isOrderVisibleInStation`, `filterOrdersForStation`, `computeStationCompletionPlan`, `filterPickupDisplayOrders`, `filterDeliveryDisplayOrders`, `detectNewlyEnteredIds`.

- [ ] **Step 1: Write the failing unit test suite**

Create `src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts`:

```ts
import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { it, expect, describe } from 'vitest';

import {
  filterOrdersForStation,
  validateKitchenStations,
  detectNewlyEnteredIds,
  filterPickupDisplayOrders,
  getEffectiveKitchenStations,
  computeStationCompletionPlan,
  filterDeliveryDisplayOrders,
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

    // Chapa concludes -> not ready yet, Expedição still waits for Açaí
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

    // Açaí concludes -> Expedição now receives the order, still not ready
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

    // Expedição concludes -> now shouldMarkOrderReady = true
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts`
Expected: FAIL (module `../kitchen-station-domain` not found).

- [ ] **Step 3: Implement `src/sections/pos/kitchen/kitchen-station-domain.ts`**

Create `src/sections/pos/kitchen/kitchen-station-domain.ts`:

```ts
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
  for (const st of stations) {
    if (!st.id.trim() || !st.name.trim()) {
      return { valid: false, error: 'Todas as praças precisam de nome.' };
    }
    byId.set(st.id, st);
  }

  for (const st of stations) {
    if (!st.active) continue;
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

    // Cycle detection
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

  // Fallback: never orphan an active order if no category matched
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
    if (applicableMap.has(current.id)) continue;
    applicableMap.set(current.id, current);
    if (current.nextStationId && byId.has(current.nextStationId)) {
      queue.push(byId.get(current.nextStationId)!);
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

  // Upstream gate: every applicable station pointing to this station must be done first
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
    .sort((a, b) => (Date.parse(getOrderArrivalIso(a)) || 0) - (Date.parse(getOrderArrivalIso(b)) || 0));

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
    .sort((a, b) => (Date.parse(getOrderArrivalIso(a)) || 0) - (Date.parse(getOrderArrivalIso(b)) || 0));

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
```

- [ ] **Step 4: Run tests and lint/tsc**

Run:
```bash
npx vitest run src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/kitchen-station-domain.ts src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/kitchen-station-domain.ts src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts
```
Expected: All tests PASS, 0 ESLint errors/warnings.

- [ ] **Step 5: Commit**

```bash
git add src/sections/pos/kitchen/kitchen-station-domain.ts src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts
git commit -m "feat(kds): add kitchen station routing domain and unit tests"
```

---

### Task 2: Firestore Integration (`platform.ts` & `online-orders.ts`)

**Files:**
- Modify: `src/api/firestore/platform.ts` (add `kitchenStations?: KitchenStationConfig[]` to `Enterprise`, `mapEnterprise`, `updateEnterpriseSettings`)
- Modify: `src/api/firestore/online-orders.ts` (add `kitchenStationProgress` to `OnlineOrder`, `mapOnlineOrder`, and export `updateOnlineOrderKitchenProgress`)

**Interfaces:**
- Consumes: `KitchenStationConfig`, `KitchenStationOrderProgress` from `src/sections/pos/kitchen/kitchen-station-domain`.
- Produces:
  - `Enterprise.kitchenStations?: KitchenStationConfig[]`
  - `updateEnterpriseSettings(enterpriseId, { kitchenStations })`
  - `OnlineOrder.kitchenStationProgress?: Record<string, KitchenStationOrderProgress>`
  - `updateOnlineOrderKitchenProgress(enterpriseId: string, orderId: string, kitchenStationProgress: Record<string, KitchenStationOrderProgress>): Promise<void>`

- [ ] **Step 1: Update `src/api/firestore/platform.ts`**

Add type import:
```ts
import type { KitchenStationConfig } from 'src/sections/pos/kitchen/kitchen-station-domain';
```
In `Enterprise` type, add:
```ts
  kitchenStations?: KitchenStationConfig[];
```
In `mapEnterprise`, map:
```ts
    kitchenStations: Array.isArray(data.kitchenStations)
      ? (data.kitchenStations as KitchenStationConfig[])
      : undefined,
```
In `updateEnterpriseSettings` parameter `data`, add:
```ts
    kitchenStations?: KitchenStationConfig[];
```

- [ ] **Step 2: Update `src/api/firestore/online-orders.ts`**

Add type import:
```ts
import type { KitchenStationOrderProgress } from 'src/sections/pos/kitchen/kitchen-station-domain';
```
In `OnlineOrder` type, add:
```ts
  kitchenStationProgress?: Record<string, KitchenStationOrderProgress>;
```
In `mapOnlineOrder`, map:
```ts
    kitchenStationProgress:
      data.kitchenStationProgress && typeof data.kitchenStationProgress === 'object'
        ? (data.kitchenStationProgress as Record<string, KitchenStationOrderProgress>)
        : undefined,
```
Export `updateOnlineOrderKitchenProgress`:
```ts
export async function updateOnlineOrderKitchenProgress(
  enterpriseId: string,
  orderId: string,
  kitchenStationProgress: Record<string, KitchenStationOrderProgress>
): Promise<void> {
  const ref = doc(enterpriseCollection(enterpriseId, 'onlineOrders'), orderId);
  await updateDoc(ref, {
    kitchenStationProgress,
    updatedAt: new Date().toISOString(),
  });
}
```

- [ ] **Step 3: Verify lint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/api/firestore/platform.ts src/api/firestore/online-orders.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/platform.ts src/api/firestore/online-orders.ts
./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 4: Commit**

```bash
git add src/api/firestore/platform.ts src/api/firestore/online-orders.ts
git commit -m "feat(kds): persist kitchenStations on enterprise and station progress on onlineOrders"
```

---

### Task 3: Reliable Web Audio & Speech Alert Engine

**Files:**
- Create: `src/sections/pos/kitchen/kitchen-audio.ts`

**Interfaces:**
- Produces:
  - Type `AudioUnlockState = 'running' | 'suspended' | 'unsupported'`
  - Functions: `getAudioUnlockState`, `unlockKitchenAudio`, `subscribeAudioUnlockState`, `attachAudioUnlockListeners`, `playNewOrderChime`, `playOrderReadyChime`, `announcePickupReady`.

- [ ] **Step 1: Implement `src/sections/pos/kitchen/kitchen-audio.ts`**

Create `src/sections/pos/kitchen/kitchen-audio.ts` with:
- Singleton `AudioContext` (`sharedAudioCtx`) with `webkitAudioContext` fallback.
- Listener registry (`listeners: Set<(state: AudioUnlockState) => void>`) so React components stay synced when `ctx.resume()` succeeds.
- `attachAudioUnlockListeners()` attaching `pointerdown` and `keydown` listeners on `window` and returning a cleanup function.
- `playToneSequence(notes)` scheduling clean sine/triangle notes with exponential gain ramp (no clicks/pops).
- `playNewOrderChime()`: 3-note bright kitchen bell (`880Hz`, `1108.73Hz`, `1318.51Hz`).
- `playOrderReadyChime()`: 2-note warm chime repeated gently (`587.33Hz`, `880Hz`).
- `announcePickupReady(code: string, customerName?: string)`: uses `window.speechSynthesis` in `pt-BR` to speak `"Pedido ${code}, ${customerName}, pronto para retirada"` (or without name if empty), wrapped in try/catch.

- [ ] **Step 2: Verify lint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/kitchen-audio.ts
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/kitchen-audio.ts
./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/kitchen/kitchen-audio.ts
git commit -m "feat(kds): add singleton Web Audio chime and pickup voice announcement engine"
```

---

### Task 4: Praças Configuration Dialog (`kitchen-stations-dialog.tsx`)

**Files:**
- Create: `src/sections/pos/kitchen/kitchen-stations-dialog.tsx`

**Interfaces:**
- Consumes: `KitchenStationConfig`, `KitchenStationEntryMode`, `DEFAULT_KITCHEN_STATION`, `validateKitchenStations` from `./kitchen-station-domain`; `listProductCategories` from `src/api/firestore/product-categories`; `updateEnterpriseSettings` from `src/api/firestore/platform`.
- Produces: `KitchenStationsDialog({ open, onClose, enterpriseId, initialStations, onSaved })`.

- [ ] **Step 1: Implement `src/sections/pos/kitchen/kitchen-stations-dialog.tsx`**

Build a clean MUI `Dialog` (`maxWidth="md" fullWidth`) allowing:
- Listing all configured Praças (pre-seeded with `DEFAULT_KITCHEN_STATION` if empty when user adds their first station).
- Per-station editor row/card:
  - Name (`TextField`) + Color picker swatches (`#FF9800`, `#8B5CF6`, `#0284C7`, `#22C55E`, `#EF4444`, `#EC4899`)
  - Entry mode (`Select`): `Todos os itens` (`all`), `Categorias específicas` (`categories`), `Somente encaminhados (ex.: Expedição)` (`handoff_only`)
  - Multi-select `Autocomplete` of `categoryNames` loaded from `listProductCategories(enterpriseId)` when `entryMode === 'categories'`
  - Destination (`Select`): `Marcar pedido como Pronto` (`''` → `null`) or any other active station (`nextStationId`)
  - Active switch + delete button (keeping at least 1 station or allowing reset to default)
- Button `+ Nova praça`
- Save button validating with `validateKitchenStations(draft)` before calling `updateEnterpriseSettings(enterpriseId, { kitchenStations: normalized })`, showing `toast.success` / `toast.error` via `getFirebaseErrorMessage`, and calling `onSaved(normalized)`.

- [ ] **Step 2: Verify lint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/kitchen-stations-dialog.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/kitchen-stations-dialog.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/kitchen/kitchen-stations-dialog.tsx
git commit -m "feat(kds): add KitchenStationsDialog to configure Praças and routing"
```

---

### Task 5: Chromeless TV/Tablet Display Boards (Kitchen, Pickup, Delivery)

**Files:**
- Create: `src/sections/pos/kitchen/display/kitchen-station-board.tsx`
- Create: `src/sections/pos/kitchen/display/pickup-display-board.tsx`
- Create: `src/sections/pos/kitchen/display/delivery-display-board.tsx`

**Interfaces:**
- `KitchenStationBoard({ orders, station, nextStationName, productCategoryById, columns, fontScale, nowMs, targetMinutes, updatingId, onToggleItemCheck, onConcludeOrder, onPrintOrder })`
- `PickupDisplayBoard({ preparing, ready, highlightedIds })`
- `DeliveryDisplayBoard({ preparing, ready, outForDelivery, highlightedIds, nowMs })`

- [ ] **Step 1: Implement `kitchen-station-board.tsx`**

Light high-contrast horizontal ticket grid (`gridTemplateColumns: repeat(columns, minmax(0, 1fr))`), full remaining viewport height:
- Each card has `4px` left border by channel (`#7C3AED` table, `#0284C7` delivery, `#EA580C` pickup), rounded corners, full height flex column.
- Header: primary title (`Mesa X` or `#CODE`), subtitle (`HH:mm`, channel badge, waiter/customer name), SLA timer badge (`MM:SS`) colored green/warning/error.
- Scrollable item list scaled by `fontScale`: large circular check icon + bold `qty` + product name (strikethrough + muted when checked) + complements + item notes; order notes pinned at bottom of list.
- Sticky footer: Print icon button (`onPrintOrder(order)`) + full-width green `LoadingButton` (`Concluir` or `Enviar para ${nextStationName}`).
- Empty state centered cleanly (`"Praça em dia!"`).

- [ ] **Step 2: Implement `pickup-display-board.tsx`**

Dark high-contrast 2-column TV display (`#0F171E` canvas, `#161F28` column panels, matching Screenshot 1):
- Optional top highlight alert banner when `highlightedIds.size > 0` showing the newest ready order code + customer name (`"Pedido #042 — Maria Silva está PRONTO!"`).
- Left panel: amber header (`#F5B742`, dark bold text `EM PREPARO` + count), responsive grid of dark cards with large `#CODE` and customer name (when present).
- Right panel: emerald header (`#38D399`, dark bold text `PRONTO` + count), responsive grid of cards with oversized `#CODE` + customer name, glowing green border/animation for orders in `highlightedIds`.
- Empty text `"Nenhum pedido"` in muted gray when a column has 0 orders.

- [ ] **Step 3: Implement `delivery-display-board.tsx`**

Dark high-contrast 3-column TV display (`1fr 1.25fr 0.85fr`, `#0F171E` canvas, `#161F28` panels):
- Column 1 (`#F5B742` `EM PREPARO`): delivery orders preparing — `#CODE`, short address/neighborhood, elapsed timer.
- Column 2 (`#38D399` `PRONTO PARA COLETA`): delivery orders ready — large `#CODE`, customer name, address, payment badge (`Pago online` vs `Cobrar na entrega` + method label), wait timer since `readyAt`, glowing green highlight for `highlightedIds`.
- Column 3 (`#38BDF8` `EM ROTA`): compact list of `out_for_delivery` orders — `#CODE`, customer/neighborhood, dispatch time.
- Read-only (zero mutation buttons).

- [ ] **Step 4: Verify lint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/display/kitchen-station-board.tsx src/sections/pos/kitchen/display/pickup-display-board.tsx src/sections/pos/kitchen/display/delivery-display-board.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/display/kitchen-station-board.tsx src/sections/pos/kitchen/display/pickup-display-board.tsx src/sections/pos/kitchen/display/delivery-display-board.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 5: Commit**

```bash
git add src/sections/pos/kitchen/display/kitchen-station-board.tsx src/sections/pos/kitchen/display/pickup-display-board.tsx src/sections/pos/kitchen/display/delivery-display-board.tsx
git commit -m "feat(kds): add chromeless Kitchen Station, Pickup TV, and Delivery TV boards"
```

---

### Task 6: Chromeless Display Shell & Route (`/pos/display`)

**Files:**
- Create: `src/sections/pos/kitchen/display/pos-display-view.tsx`
- Create: `src/pages/pos/display.tsx`
- Create: `src/routes/sections/pos-display.tsx`
- Modify: `src/routes/paths.ts`
- Modify: `src/routes/sections/index.tsx`

**Interfaces:**
- Consumes: `KitchenStationBoard`, `PickupDisplayBoard`, `DeliveryDisplayBoard`, `OrderTicketPrintDialog`, `kitchen-audio.ts`, `kitchen-station-domain.ts`, `subscribeOnlineOrders`, `updateOnlineOrderKitchenProgress`, `updateOnlineOrderStatusCf`, `getEnterprise`, `listProducts`.
- Produces: Route `/pos/display` + `paths.posDisplay.root` & `paths.posDisplay.mode(mode, stationId?)`.

- [ ] **Step 1: Implement `src/sections/pos/kitchen/display/pos-display-view.tsx`**

Build the full-viewport (`100vw`, `100dvh`) shell:
- Reads/writes `localStorage` key `erp.posDisplay.prefs.v1.${enterpriseId}` (`mode`, `stationId`, `columns`, `fontScale`, `soundEnabled`, `voiceEnabled`, `targetMinutes`) and honors `?mode=...&station=...` URL params.
- Loads `enterprise` (`getEnterprise`), `products` (`listProducts`) to build `productCategoryById`, and subscribes to `subscribeOnlineOrders(enterpriseId, ...)`.
- Attaches `attachAudioUnlockListeners()` and subscribes to `subscribeAudioUnlockState()`; renders the clickable autoplay-unlock banner whenever `soundEnabled && audioState === 'suspended'`.
- Tracks previous visible IDs via `useRef<Set<string> | null>(null)` per mode/station (resetting to `null` when switching mode or station so switching never triggers false chimes!):
  - In `kitchen` mode: plays `playNewOrderChime()` when `detectNewlyEnteredIds` returns new order IDs.
  - In `pickup` mode: plays `playOrderReadyChime()` + `announcePickupReady(...)` (if `voiceEnabled`) and adds IDs to `highlightedIds` (auto-cleared after 12s) when new orders enter `PRONTO`.
  - In `delivery` mode: plays `playOrderReadyChime()` and adds IDs to `highlightedIds` (auto-cleared after 12s) when new orders enter `PRONTO PARA COLETA`.
- Top bar (`52px`):
  - Left: Monitor dropdown listing active Praças (colored dot + name), divider, `Retirada`, `Entregadores`; plus `enterprise.name`.
  - Right: mode-specific controls (`X na praça` + `+Y na fila`, columns `3/4/5`, `A-`/`A+` for kitchen; voice toggle for pickup), sound toggle, "Testar som" button, and Fullscreen toggle (`document.fullscreenElement`).
- Renders `OrderTicketPrintDialog` when a kitchen card's print icon is clicked.

- [ ] **Step 2: Create page and route files and wire router**

- Create `src/pages/pos/display.tsx` rendering `<Helmet><title>Monitor Operacional | {CONFIG.appName}</title></Helmet>` + `<PosDisplayView />`.
- Create `src/routes/sections/pos-display.tsx`:
  ```tsx
  import { lazy, Suspense } from 'react';

  import { CONFIG } from 'src/config-global';

  import { LoadingScreen } from 'src/components/loading-screen';

  import { AuthGuard, ClaimsGuard, PermissionGuard } from 'src/auth/guard';

  const PosDisplayPage = lazy(() => import('src/pages/pos/display'));

  const content = (
    <ClaimsGuard>
      <PermissionGuard permission="pos">
        <Suspense fallback={<LoadingScreen />}>
          <PosDisplayPage />
        </Suspense>
      </PermissionGuard>
    </ClaimsGuard>
  );

  export const posDisplayRoutes = [
    {
      path: 'pos/display',
      element: CONFIG.auth.skip ? content : <AuthGuard>{content}</AuthGuard>,
    },
  ];
  ```
- Update `src/routes/paths.ts` to add:
  ```ts
  posDisplay: {
    root: '/pos/display',
    mode: (mode: 'kitchen' | 'pickup' | 'delivery', stationId?: string) => {
      const params = new URLSearchParams({ mode });
      if (stationId) params.set('station', stationId);
      return `/pos/display?${params.toString()}`;
    },
  },
  ```
- Update `src/routes/sections/index.tsx` to import and spread `...posDisplayRoutes`.

- [ ] **Step 3: Verify lint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/display/pos-display-view.tsx src/pages/pos/display.tsx src/routes/sections/pos-display.tsx src/routes/paths.ts src/routes/sections/index.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/display/pos-display-view.tsx src/pages/pos/display.tsx src/routes/sections/pos-display.tsx src/routes/paths.ts src/routes/sections/index.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 4: Commit**

```bash
git add src/sections/pos/kitchen/display/pos-display-view.tsx src/pages/pos/display.tsx src/routes/sections/pos-display.tsx src/routes/paths.ts src/routes/sections/index.tsx
git commit -m "feat(kds): add chromeless /pos/display monitor shell and authenticated route"
```

---

### Task 7: Upgrade `/dashboard/pos/kitchen` Management View + Final Verification

**Files:**
- Modify: `src/sections/pos/kitchen/view/kitchen-kds-view.tsx`

**Interfaces:**
- Consumes: `KitchenStationsDialog`, `paths.posDisplay`, `kitchen-audio.ts` (`playNewOrderChime`, `unlockKitchenAudio`, `attachAudioUnlockListeners`, `subscribeAudioUnlockState`), `getEnterprise`.

- [ ] **Step 1: Upgrade `src/sections/pos/kitchen/view/kitchen-kds-view.tsx`**

1. Remove inline `playKitchenBell` and replace with `kitchen-audio.ts` (`playNewOrderChime`, `unlockKitchenAudio`, `attachAudioUnlockListeners`, `subscribeAudioUnlockState`).
2. Add clickable autoplay-unlock `<Alert>` when `soundEnabled && audioState === 'suspended'`, plus a **"Testar som"** tooltip `IconButton` beside the volume toggle.
3. Load `enterprise` via `getEnterprise(enterpriseId)` to pass `enterprise?.kitchenStations` into `<KitchenStationsDialog />`.
4. Add two buttons in `CustomBreadcrumbs.action`:
   - **"Praças"** (`Button` outlined, opens `KitchenStationsDialog`)
   - **"Abrir Tela TV / Tablet"** (`Button` contained with dropdown `Menu` opening in `_blank`: `Cozinha (Praça)` → `/pos/display?mode=kitchen`, `Retirada (TV / Balcão)` → `/pos/display?mode=pickup`, `Entregadores (TV)` → `/pos/display?mode=delivery`).
5. Fix `handleAdvanceOrder`:
   ```ts
   const nextStatus = order.fulfillmentStatus === 'accepted' ? 'preparing' : 'ready';
   ```
   so concluding a preparing order in the management KDS moves it to `ready` (synced with Kanban, Retirada TV, and Entregadores TV).

- [ ] **Step 2: Run full verification suite**

Run:
```bash
npx vitest run src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts src/sections/pos/kitchen/__tests__/kitchen-kds-domain.test.ts
./node_modules/.bin/eslint --fix src/sections/pos/kitchen/view/kitchen-kds-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/kitchen/view/kitchen-kds-view.tsx src/sections/pos/kitchen/kitchen-station-domain.ts src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts src/sections/pos/kitchen/kitchen-audio.ts src/sections/pos/kitchen/kitchen-stations-dialog.tsx src/sections/pos/kitchen/display/kitchen-station-board.tsx src/sections/pos/kitchen/display/pickup-display-board.tsx src/sections/pos/kitchen/display/delivery-display-board.tsx src/sections/pos/kitchen/display/pos-display-view.tsx src/pages/pos/display.tsx src/routes/sections/pos-display.tsx src/routes/paths.ts src/routes/sections/index.tsx src/api/firestore/platform.ts src/api/firestore/online-orders.ts
./node_modules/.bin/tsc --noEmit
```
Expected: All Vitest tests PASS, 0 ESLint errors/warnings, 0 TypeScript errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/kitchen/view/kitchen-kds-view.tsx
git commit -m "feat(kds): add TV/tablet display launcher, Praças config button, reliable audio and ready transition"
```
