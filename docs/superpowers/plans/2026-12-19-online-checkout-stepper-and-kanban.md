# Online Storefront Card UX, 4-Step Checkout & Online Orders Kanban Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the 3 approved UX & operational upgrades from `docs/superpowers/specs/2026-12-19-online-checkout-stepper-and-kanban-design.md`: clickable product cards with bag-selected state on `/p/:slug`, a 4-step checkout wizard with scheduling on `/p/:slug/checkout`, and a 4-column fixed-viewport Kanban (`Em análise | Em preparo | Pronto | Em entrega`) with `Hoje | Agendado` filter and pending-only bell loop on `/dashboard/pos/online-orders`.

**Architecture:** Evolve the online order domain in `functions/online-orders.js` and `src/api/firestore/online-orders.ts` to add `fulfillmentStatus: 'ready'` (`readyAt`) and `scheduledFor?: string` (ISO). Modularize the 1,900-line `public-checkout-view.tsx` into 4 focused step components under `src/sections/public-store/checkout/`, and upgrade the Kanban board to CSS Grid 4-column fixed viewport layout (matching Minimals `KanbanView`) with a 6-second bell loop restricted to `pendingCount > 0`.

**Tech Stack:** React 18, TypeScript (strict), MUI 5, `@dnd-kit/core`, Zod, Vitest, Firebase Cloud Functions v2, Cloud Firestore, i18next (`pt`/`en`/`es`).

## Global Constraints

- Auth is always Firebase (`CONFIG.auth.method = 'firebase'`).
- Firestore collections/fields stay in English (`ready`, `readyAt`, `scheduledFor`).
- New UI copy must be added to `src/locales/langs/pt/common.json`, `en/common.json`, and `es/common.json` (PT-BR default).
- Every `.ts`/`.tsx` edit MUST pass:
  1. `./node_modules/.bin/eslint --fix <files>`
  2. `./node_modules/.bin/eslint --max-warnings=0 <files>`
  3. `./node_modules/.bin/tsc --noEmit`
- Imports must satisfy `perfectionist/sort-imports` and `perfectionist/sort-named-imports` (`order: 'asc', type: 'line-length'`) and `@typescript-eslint/consistent-type-imports`.
- Skeleton loading (`<Skeleton animation="wave" />`) preserved on all public routes.
- No coupon UI or backend logic in this plan (explicitly out of scope per spec).

---

## File Structure Map

**Backend & Domain:**
- Modify: `functions/online-orders.js` — add `'ready'` (`readyAt`) to `VALID_FULFILLMENT_STATUSES` and `stageFieldMap`; accept/validate/store `scheduledFor` in `placeOnlineOrder` and return it in `getPublicOrderStatus`.
- Modify: `src/api/firestore/online-orders.ts` — add `'ready'` to `OnlineOrderFulfillmentStatus` and `updateOnlineOrderStatusCf`, add `readyAt?: string` and `scheduledFor?: string` to `OnlineOrder`, `PlaceOnlineOrderInput`, `PublicOrderTracking`, and `mapOnlineOrder`.
- Modify: `src/sections/public-store/order-progress-stepper.tsx` — add `ready` step (`Pronto`) between `preparing` and `out_for_delivery` / `delivered`.

**Kanban (`/dashboard/pos/online-orders`):**
- Create: `public/assets/sounds/order-bell.wav` — local bell WAV asset (no runtime CORS/external dependency).
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-utils.ts` — 4 columns (`pending`, `preparing`, `ready`, `out_for_delivery`), `KanbanPeriodFilter = 'today' | 'scheduled'`, `isScheduledFutureOrder`, updated transitions & grouping.
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts` — full unit coverage for `ready`, transitions, and `today` vs `scheduled` filtering.
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-column.tsx` — header mute/unmute button on `pending` column, `flex: '1 1 auto', minHeight: 0, overflowY: 'auto'` list scroll when `columnFixed`.
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx` — `ready` transitions (`Enviar para entrega` vs `Concluir retirada`), scheduled badge (`Agendado: HH:mm` / `dd/MM HH:mm`).
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-board.tsx` — 4-column equal-width CSS Grid on `lg+` (`repeat(4, minmax(0, 1fr))`) filling viewport height when `columnFixed === true`, plus `bellMuted` / `onToggleBellMute` props forwarded to `pending` column.
- Modify: `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx` — support `ready` status & `scheduledFor` display.
- Modify: `src/sections/pos/view/online-order-list-view.tsx` — `Hoje | Agendado` tabs with counts, 6s pending-only bell loop with `localStorage` mute toggle, `DashboardContent` fixed viewport height in Kanban mode.

**Public Storefront & 4-Step Checkout:**
- Modify: `src/sections/public-store/public-cart-context.tsx` — add `updateLine(productId, qty, notes?)` helper so clicking a cart item in storefront opens fullscreen modal pre-filled and saves exact qty/notes.
- Modify: `src/sections/public-store/view/public-storefront-view.tsx` — remove inline `Adicionar` and `+/-` from product cards; make entire card clickable to open fullscreen modal; render selected border + bag-qty badge when `lineInCart` exists.
- Modify: `src/sections/public-store/public-customer-profile.ts` — add `removePublicCustomerAddress(slug, phone, addressId)`.
- Modify: `src/sections/public-store/checkout-address-picker-dialog.tsx` — add `Usar minha localização` (Geolocation + Nominatim reverse geocoding) and support `editingAddress` prop for editing saved addresses.
- Modify: `src/sections/public-store/public-store-validation.ts` & `src/sections/public-store/__tests__/public-store-validation.test.ts` — add scheduling slot builder (`buildSchedulingDays`, `buildSchedulingTimeSlots`) and per-step validators (`validateCheckoutStepDelivery`, `validateCheckoutStepPayment`).
- Create: `src/sections/public-store/checkout/checkout-stepper-footer.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-bag.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-delivery.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-payment.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-summary.tsx`
- Modify: `src/sections/public-store/view/public-checkout-view.tsx` — wire 4-step state machine, header/footer shell, upsell add, address edit/delete, scheduling state, and submission with `scheduledFor`.
- Modify: `src/locales/langs/{pt,en,es}/common.json` — add all new Kanban and Checkout i18n keys.

---

### Task 1: Add `ready` Status & `scheduledFor` Field to Backend, API, and Tracking Stepper

**Files:**
- Modify: `functions/online-orders.js`
- Modify: `src/api/firestore/online-orders.ts`
- Modify: `src/sections/public-store/order-progress-stepper.tsx`

**Interfaces:**
- Produces:
  - `OnlineOrderFulfillmentStatus` includes `'ready'`
  - `OnlineOrder.readyAt?: string`, `OnlineOrder.scheduledFor?: string`
  - `PlaceOnlineOrderInput.scheduledFor?: string`
  - `PublicOrderTracking.scheduledFor?: string`
  - `updateOnlineOrderStatusCf(enterpriseId, orderId, fulfillmentStatus: 'accepted' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered')`

- [ ] **Step 1: Update `functions/online-orders.js` for `ready` status and `scheduledFor` field**

In `functions/online-orders.js`:
1. In `VALID_FULFILLMENT_STATUSES`, add `'ready'` between `'preparing'` and `'out_for_delivery'`.
2. In `stageFieldMap` inside `updateOnlineOrderStatus`, add `ready: 'readyAt'`.
3. In `placeOnlineOrder`, read `const rawScheduledFor = String(request.data?.scheduledFor || '').trim();`:
   - If present, validate `const parsedScheduledMs = Date.parse(rawScheduledFor);`
   - If `Number.isNaN(parsedScheduledMs) || parsedScheduledMs < Date.now() - 5 * 60 * 1000`, throw `new HttpsError('invalid-argument', 'Horário de agendamento inválido ou no passado.')`.
   - Store `scheduledFor: new Date(parsedScheduledMs).toISOString()` on the created `onlineOrders/{orderId}` document.
4. In `getPublicOrderStatus` / `listPublicOrdersByPhone` response mappers, include `scheduledFor: data.scheduledFor || undefined`.

- [ ] **Step 2: Update `src/api/firestore/online-orders.ts`**

Add `'ready'` to `OnlineOrderFulfillmentStatus`, `mapFulfillmentStatus`, and `updateOnlineOrderStatusCf`:
```ts
export type OnlineOrderFulfillmentStatus =
  | 'pending'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'out_for_delivery'
  | 'delivered'
  | 'rejected'
  | 'cancelled';
```
Add `readyAt?: string;` and `scheduledFor?: string;` to `OnlineOrder`, `scheduledFor?: string;` to `PlaceOnlineOrderInput` and `PublicOrderTracking`, and map both in `mapOnlineOrder`:
```ts
    readyAt: optStr(data.readyAt),
    scheduledFor: optStr(data.scheduledFor),
```

- [ ] **Step 3: Update `src/sections/public-store/order-progress-stepper.tsx`**

Update `STEP_INDEX`, `getFulfillmentLabel`, and `steps`:
```ts
const STEP_INDEX: Record<OnlineOrderFulfillmentStatus, number> = {
  pending: 0,
  accepted: 1,
  preparing: 1,
  ready: 2,
  out_for_delivery: 3,
  delivered: 4,
  rejected: -1,
  cancelled: -1,
};
```
In `getFulfillmentLabel`:
```ts
    case 'ready':
      return {
        label: deliveryType === 'delivery' ? 'Pronto p/ envio' : 'Pronto para retirada',
        color: 'info',
      };
```
In `steps` array inside `OrderProgressStepper`:
```ts
  const steps: StepDef[] = [
    { key: 'pending', label: 'Em análise', icon: 'solar:document-text-bold' },
    { key: 'preparing', label: 'Em preparo', icon: 'solar:fire-bold' },
    { key: 'ready', label: 'Pronto', icon: 'solar:check-circle-bold' },
    {
      key: 'out_for_delivery',
      label:
        deliveryType === 'delivery'
          ? 'Em entrega'
          : deliveryType === 'table'
            ? 'Servindo'
            : 'Retirando',
      icon:
        deliveryType === 'delivery'
          ? 'mdi:moped'
          : deliveryType === 'table'
            ? 'ic:round-table-restaurant'
            : 'solar:shop-bold',
    },
    { key: 'delivered', label: 'Finalizado', icon: 'solar:verified-check-bold' },
  ];
```

- [ ] **Step 4: Run lint & typecheck**

Run:
```bash
./node_modules/.bin/eslint --fix src/api/firestore/online-orders.ts src/sections/public-store/order-progress-stepper.tsx && ./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/online-orders.ts src/sections/public-store/order-progress-stepper.tsx && ./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 5: Commit**

```bash
git add functions/online-orders.js src/api/firestore/online-orders.ts src/sections/public-store/order-progress-stepper.tsx
git commit -m "feat(online-orders): add ready fulfillment status and scheduledFor field"
```

---

### Task 2: Kanban Utilities (`Em análise | Em preparo | Pronto | Em entrega` + `Hoje | Agendado`) with TDD

**Files:**
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-utils.ts`
- Test: `src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts`

**Interfaces:**
- Consumes: `OnlineOrder`, `OnlineOrderFulfillmentStatus` (including `'ready'`, `scheduledFor`) from Task 1.
- Produces:
  - `KanbanColumnId = 'pending' | 'preparing' | 'ready' | 'out_for_delivery'`
  - `KanbanPeriodFilter = 'today' | 'scheduled'`
  - `isScheduledFutureOrder(order: OnlineOrder, now?: Date): boolean`
  - `filterOrdersByKanbanPeriod(orders: OnlineOrder[], period: KanbanPeriodFilter, now?: Date): OnlineOrder[]`
  - `getNextKanbanStatus(order: OnlineOrder, columnId: KanbanColumnId): 'preparing' | 'ready' | 'out_for_delivery' | 'delivered' | null`
  - `resolveKanbanTransition(order: OnlineOrder, targetColumn: KanbanColumnId): TransitionPlan`

- [ ] **Step 1: Write failing tests in `online-order-kanban-utils.test.ts`**

Update `online-order-kanban-utils.test.ts` to assert:
1. `KANBAN_COLUMN_IDS` equals `['pending', 'preparing', 'ready', 'out_for_delivery']`.
2. `resolveKanbanTransition` allows `pending -> preparing` (`accept`), `preparing -> ready`, `ready -> out_for_delivery`, and blocks `pending -> ready` (`must_accept_first`) and `preparing -> pending` (`cannot_revert_to_pending`).
3. `groupOrdersByColumn` places `ready` orders in `grouped.ready` and excludes `delivered`, `rejected`, and `cancelled` orders from all 4 columns.
4. `isScheduledFutureOrder` returns `true` for future `scheduledFor` and `false` for missing or past `scheduledFor`.
5. `filterOrdersByKanbanPeriod`:
   - `'scheduled'` returns only active orders with future `scheduledFor`.
   - `'today'` returns active orders without future `scheduledFor` (including scheduled orders whose time has already arrived).
6. `buildOrderJourney` includes `ready` (`readyAt`) between `preparing` and `dispatched`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts`
Expected: FAIL (old `delivered` column / `'7d' | 'all'` period / missing `isScheduledFutureOrder`).

- [ ] **Step 3: Implement updated `online-order-kanban-utils.ts`**

```ts
export type KanbanColumnId = 'pending' | 'preparing' | 'ready' | 'out_for_delivery';

export type KanbanPeriodFilter = 'today' | 'scheduled';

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
```
Implement `getOrderColumnId` (returns `null` for `delivered`, `rejected`, `cancelled`; maps `'accepted'`/`'preparing'` to `'preparing'`, `'ready'` to `'ready'`, `'out_for_delivery'` to `'out_for_delivery'`), `isScheduledFutureOrder`, `filterOrdersByKanbanPeriod`, `getNextKanbanStatus`:
```ts
export function isScheduledFutureOrder(order: OnlineOrder, now: Date = new Date()): boolean {
  if (!order.scheduledFor) return false;
  const scheduledMs = Date.parse(order.scheduledFor);
  if (Number.isNaN(scheduledMs)) return false;
  return scheduledMs > now.getTime();
}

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
```

- [ ] **Step 4: Run tests, lint, and typecheck**

Run:
```bash
npx vitest run src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts && ./node_modules/.bin/eslint --fix src/sections/pos/online-order-kanban/online-order-kanban-utils.ts src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts && ./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/online-order-kanban/online-order-kanban-utils.ts src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts
```
Expected: ALL tests PASS, 0 lint errors/warnings.

- [ ] **Step 5: Commit**

```bash
git add src/sections/pos/online-order-kanban/online-order-kanban-utils.ts src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts
git commit -m "feat(kanban): 4 active columns with ready status and today/scheduled filter"
```

---

### Task 3: Kanban UI, Bell Loop Sound (`Em análise` Only), Fixed Viewport Layout & i18n

**Files:**
- Create: `public/assets/sounds/order-bell.wav`
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-column.tsx`
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx`
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-board.tsx`
- Modify: `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx`
- Modify: `src/sections/pos/view/online-order-list-view.tsx`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

**Interfaces:**
- Consumes: Task 2 `KANBAN_COLUMNS`, `KanbanColumnId`, `KanbanPeriodFilter`, `getNextKanbanStatus`, `isScheduledFutureOrder`, `filterOrdersByKanbanPeriod`.
- Produces: Complete 4-column fixed-viewport Kanban view at `/dashboard/pos/online-orders` with bell loop audio and `Hoje | Agendado` tabs.

- [ ] **Step 1: Add local bell WAV sound asset `public/assets/sounds/order-bell.wav`**

Download or synthesize a clean 0.9s pleasant service bell WAV file at `public/assets/sounds/order-bell.wav` (e.g. downloading the reference bell or generating a 44.1kHz PCM bell chime via Node script if offline, so the asset is self-hosted in `public/assets/sounds/order-bell.wav` with zero external runtime dependency).

- [ ] **Step 2: Update `online-order-kanban-column.tsx`**

- Accept optional `bellMuted?: boolean` and `onToggleBellMute?: () => void`.
- When `column.id === 'pending'` and `onToggleBellMute` is passed, render a compact `<Tooltip>` + `<IconButton size="small">` in the column header next to the counter `<Label>` with `solar:volume-loud-bold` (when unmuted) / `solar:volume-cross-bold` (when muted).
- Update `StyledColumn` and `<ul>` list so that when `columnFixed === true`:
  - `StyledColumn`: `width: { xs: 'var(--column-width, 300px)', lg: '100%' }`, `minWidth: 0`, `height: '100%'`, `minHeight: 0`, `display: 'flex'`, `flexDirection: 'column'`.
  - Cards `<ul>`: `flex: '1 1 auto'`, `minHeight: 0`, `overflowY: 'auto'` (removing the rigid `maxHeight: calc(100vh - 340px)` in favor of true flex height inheritance).
- Update `onChangeStatus` prop type to accept `'preparing' | 'ready' | 'out_for_delivery' | 'delivered'`.

- [ ] **Step 3: Update `online-order-kanban-card.tsx` and `online-order-details-drawer.tsx`**

- Update `onChangeStatus` type to `'preparing' | 'ready' | 'out_for_delivery' | 'delivered'`.
- Use `getNextKanbanStatus(order, columnId)` for the primary 1-click button:
  - `pending` → `Aceitar` (`preparing`)
  - `preparing` → `Marcar Pronto` (`ready`)
  - `ready` → `Enviar p/ entrega` (`out_for_delivery` if delivery) or `Concluir` (`delivered` if pickup/table)
  - `out_for_delivery` → `Concluir entrega` (`delivered`)
- If `order.scheduledFor` is set, render a highlighted `<Label variant="soft" color="info">` with `solar:calendar-mark-bold` icon showing `Agendado: dd/MM HH:mm` (or `Hoje HH:mm`).
- In `online-order-details-drawer.tsx`, support `ready` status button and display `scheduledFor` when present.

- [ ] **Step 4: Update `online-order-kanban-board.tsx`**

- Accept `bellMuted: boolean` and `onToggleBellMute: () => void` and pass them to the `pending` column.
- Update the columns container layout:
  - When `columnFixed === true`:
    ```tsx
    <Box
      sx={{
        flex: '1 1 auto',
        minHeight: 0,
        height: '100%',
        overflowX: { xs: 'auto', lg: 'hidden' },
        pb: 2,
      }}
    >
      <Box
        sx={{
          display: { xs: 'flex', lg: 'grid' },
          gridTemplateColumns: { lg: 'repeat(4, minmax(0, 1fr))' },
          gap: 'var(--column-gap)',
          height: '100%',
          minHeight: 0,
          alignItems: 'stretch',
        }}
      >
        {KANBAN_COLUMNS.map((col) => ( ... ))}
      </Box>
    </Box>
    ```
  - When `columnFixed === false`: flexible auto-height grid/row.

- [ ] **Step 5: Update `online-order-list-view.tsx` (Hoje/Agendado Tabs, Bell Loop, Fixed Viewport)**

1. Replace the 3-tab period selector (`today | 7d | all`) with **2 tabs only**: `Hoje` (`today`) and `Agendado` (`scheduled`), each displaying its active count badge (`todayCount`, `scheduledCount`).
2. Add bell loop logic restricted strictly to `Em análise`:
   - Persist `bellMuted` in `localStorage` (`erp.onlineOrders.bellMuted`, default `false`).
   - Compute `pendingCount` from active `rows` where `r.status === 'pending'`.
   - Maintain a `useRef<HTMLAudioElement | null>(null)` pointing to `/assets/sounds/order-bell.wav`.
   - `useEffect`: when `pendingCount > 0 && !bellMuted`, play bell immediately on transition into `pendingCount > 0` (or new pending order) and set `window.setInterval(playBell, 6000)`. On cleanup or when `pendingCount === 0 || bellMuted`, `clearInterval` and pause/reset audio. Catch autoplay errors gracefully and fallback to `playLoudOrderAlertSound()`.
3. When `viewMode === 'kanban' && columnFixed`, apply Minimals Kanban fixed viewport `sx` to `<DashboardContent>`:
   ```tsx
   sx={
     viewMode === 'kanban' && columnFixed
       ? {
           flex: '1 1 0',
           display: 'flex',
           flexDirection: 'column',
           overflow: { lg: 'hidden' },
           pb: 0,
           height: { lg: 'calc(100vh - var(--layout-header-desktop-height, 72px))' },
         }
       : undefined
   }
   ```
4. Update `handleChangeStatus` parameter type to `'preparing' | 'ready' | 'out_for_delivery' | 'delivered'`.

- [ ] **Step 6: Add i18n keys in `pt`, `en`, and `es` `common.json`**

Add/update under `onlineOrders.kanban`:
- `columns.pending`: `"Em análise"` / `"In review"` / `"En análisis"`
- `columns.preparing`: `"Em preparo"` / `"Preparing"` / `"En preparación"`
- `columns.ready`: `"Pronto"` / `"Ready"` / `"Listo"`
- `columns.out_for_delivery`: `"Em entrega"` / `"Out for delivery"` / `"En entrega"`
- `periodToday`: `"Hoje"` / `"Today"` / `"Hoy"`
- `periodScheduled`: `"Agendado"` / `"Scheduled"` / `"Programado"`
- `actions.markReady`: `"Marcar pronto"` / `"Mark ready"` / `"Marcar listo"`
- `actions.finish`: `"Concluir entrega"` / `"Complete"` / `"Finalizar"`
- `bellMute` / `bellUnmute` tooltips.

- [ ] **Step 7: Run lint, typecheck, and tests**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/view/online-order-list-view.tsx src/sections/pos/online-order-kanban/online-order-kanban-board.tsx src/sections/pos/online-order-kanban/online-order-kanban-column.tsx src/sections/pos/online-order-kanban/online-order-kanban-card.tsx src/sections/pos/online-order-kanban/online-order-details-drawer.tsx && ./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/view/online-order-list-view.tsx src/sections/pos/online-order-kanban/online-order-kanban-board.tsx src/sections/pos/online-order-kanban/online-order-kanban-column.tsx src/sections/pos/online-order-kanban/online-order-kanban-card.tsx src/sections/pos/online-order-kanban/online-order-details-drawer.tsx && ./node_modules/.bin/tsc --noEmit && npx vitest run src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts
```
Expected: 0 errors, 0 warnings, all tests PASS.

- [ ] **Step 8: Commit**

```bash
git add public/assets/sounds/order-bell.wav src/sections/pos/view/online-order-list-view.tsx src/sections/pos/online-order-kanban/ src/locales/langs/
git commit -m "feat(kanban): 4-column fixed layout, today/scheduled filter, and pending-only bell"
```

---

### Task 4: Public Storefront Product Card Click UX (`/p/:slug`)

**Files:**
- Modify: `src/sections/public-store/public-cart-context.tsx`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx`

**Interfaces:**
- Produces: `cart.updateLine(productId: string, qty: number, notes?: string): void` on `usePublicCart()`.

- [ ] **Step 1: Add `updateLine` to `public-cart-context.tsx`**

Add `updateLine` to `PublicCartContextValue` so editing an already-added product in the fullscreen modal updates both `qty` and `notes` atomically (and removes the line if `qty <= 0`):
```ts
  const updateLine = useCallback((productId: string, qty: number, notes?: string) => {
    setLines((prev) =>
      prev
        .map((l) => (l.productId === productId ? { ...l, qty, notes } : l))
        .filter((l) => l.qty > 0)
    );
  }, []);
```

- [ ] **Step 2: Update product card & fullscreen modal in `public-storefront-view.tsx`**

1. Remove the inline `Botão de Adição / Quantidade` block (lines ~1377–1414).
2. Make the `<Card>` clickable (`onClick={() => { if (store.isOpen && !isTableBlocked) handleOpenProduct(product); }}`) with `cursor: store.isOpen && !isTableBlocked ? 'pointer' : 'default'`.
3. Style the `<Card>` when `Boolean(lineInCart)`:
   - `borderColor: 'primary.main'` (`borderWidth: 1.5`)
   - `bgcolor: (th) => varAlpha(th.vars.palette.primary.mainChannel, 0.04)`
   - Render a compact `<Chip>` / `<Box>` badge showing `{lineInCart.qty}x na sacola` with `<Iconify icon="solar:bag-check-bold" width={14} />`.
4. In `handleOpenProduct(product)`:
   - Check if `const existing = cart.lines.find((l) => l.productId === product.id);`
   - Set `setQty(existing ? existing.qty : 1);` and `setItemNotes(existing?.notes || '');`.
5. In the modal confirm handler (`handleConfirmAdd`):
   - If `existing`, call `cart.updateLine(selectedProduct.id, qty, itemNotes.trim() || undefined)` and show `toast.success('Sacola atualizada!')`; otherwise `cart.addLine(...)`.
   - When `existing` is truthy, show a secondary `Remover da sacola` button in the modal actions.

- [ ] **Step 3: Run lint & typecheck**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/public-store/public-cart-context.tsx src/sections/public-store/view/public-storefront-view.tsx && ./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-cart-context.tsx src/sections/public-store/view/public-storefront-view.tsx && ./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 4: Commit**

```bash
git add src/sections/public-store/public-cart-context.tsx src/sections/public-store/view/public-storefront-view.tsx
git commit -m "feat(public-store): open fullscreen modal on product card click with selected bag state"
```

---

### Task 5: Checkout Validation, Scheduling Helpers, Address Delete & Geolocation Picker

**Files:**
- Modify: `src/sections/public-store/public-store-validation.ts`
- Test: `src/sections/public-store/__tests__/public-store-validation.test.ts`
- Modify: `src/sections/public-store/public-customer-profile.ts`
- Modify: `src/sections/public-store/checkout-address-picker-dialog.tsx`

**Interfaces:**
- Produces:
  - `buildSchedulingDays(now?: Date, daysCount?: number): Array<{ dateKey: string; label: string; dayOfWeek: number }>`
  - `buildSchedulingTimeSlots(dateKey: string, now?: Date, openingHours?: Array<{ day: number; open: string; close: string; closed?: boolean }>): Array<{ value: string; label: string; iso: string }>`
  - `validateSchedulingSelection(mode: 'now' | 'scheduled', scheduledFor?: string, now?: Date): string | null`
  - `removePublicCustomerAddress(slug: string, phone: string, addressId: string): PublicCustomerProfile | null`
  - `CheckoutAddressPickerDialog` supports `initialMode?: 'list' | 'create'`, `editingAddress?: SavedCustomerAddress | null`, and **`Usar minha localização`** button (Geolocation + Nominatim reverse geocoding).

- [ ] **Step 1: Write failing tests in `public-store-validation.test.ts`**

Add unit tests for:
1. `buildSchedulingDays` returns `Hoje`, `Amanhã`, and remaining days up to 7 days.
2. `buildSchedulingTimeSlots` for today only returns slots >= `now + 60 min`, and for a future day returns slots from opening time to closing time.
3. `validateSchedulingSelection` returns `null` for `'now'`, returns error message for `'scheduled'` without ISO or with past ISO, and returns `null` for future ISO.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/sections/public-store/__tests__/public-store-validation.test.ts`
Expected: FAIL (functions not exported yet).

- [ ] **Step 3: Implement scheduling helpers in `public-store-validation.ts` and `removePublicCustomerAddress` in `public-customer-profile.ts`**

Implement `buildSchedulingDays`, `buildSchedulingTimeSlots`, `validateSchedulingSelection` cleanly with pure Date math (no external library required).
In `public-customer-profile.ts`, add:
```ts
export function removePublicCustomerAddress(
  slug: string,
  phone: string,
  addressId: string
): PublicCustomerProfile | null {
  const existing = loadPublicCustomerProfile(slug, phone);
  if (!existing) return null;
  const remaining = existing.addresses.filter((a) => a.id !== addressId);
  return savePublicCustomerProfile(slug, phone, {
    fullName: existing.fullName,
    addresses: remaining,
  });
}
```

- [ ] **Step 4: Enhance `checkout-address-picker-dialog.tsx` with `Usar minha localização` and edit support**

1. Add optional props `initialMode?: 'list' | 'create'` and `editingAddress?: SavedCustomerAddress | null`.
2. When `editingAddress` is provided, prefill `draft` with its values and set title to `Editar endereço`.
3. Add an outlined button **`Usar minha localização`** (`solar:gps-bold`) in create/edit mode:
   - Calls `navigator.geolocation.getCurrentPosition`.
   - Fetches `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1` (with `Accept-Language: pt-BR`).
   - Maps `road` → `street`, `house_number` → `number`, `suburb || neighbourhood` → `neighborhood`, `city || town || village` → `city`, `state` (UF) → `state`, `postcode` → `cep`.
   - Handles permission denied / unavailable geolocation cleanly with a subtle error message (`Alert`).

- [ ] **Step 5: Run tests, lint, and typecheck**

Run:
```bash
npx vitest run src/sections/public-store/__tests__/public-store-validation.test.ts && ./node_modules/.bin/eslint --fix src/sections/public-store/public-store-validation.ts src/sections/public-store/__tests__/public-store-validation.test.ts src/sections/public-store/public-customer-profile.ts src/sections/public-store/checkout-address-picker-dialog.tsx && ./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-store-validation.ts src/sections/public-store/__tests__/public-store-validation.test.ts src/sections/public-store/public-customer-profile.ts src/sections/public-store/checkout-address-picker-dialog.tsx && ./node_modules/.bin/tsc --noEmit
```
Expected: ALL tests PASS, 0 errors/warnings.

- [ ] **Step 6: Commit**

```bash
git add src/sections/public-store/public-store-validation.ts src/sections/public-store/__tests__/public-store-validation.test.ts src/sections/public-store/public-customer-profile.ts src/sections/public-store/checkout-address-picker-dialog.tsx
git commit -m "feat(checkout): scheduling slot helpers, address deletion, and geolocation picker"
```

---

### Task 6: Create the 4-Step Checkout Subcomponents (`src/sections/public-store/checkout/`)

**Files:**
- Create: `src/sections/public-store/checkout/checkout-stepper-footer.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-bag.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-delivery.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-payment.tsx`
- Create: `src/sections/public-store/checkout/checkout-step-summary.tsx`

**Interfaces:**
- Consumes: `PublicCartLine`, `PublicStorefront`, `PublicStorefrontProduct`, `OnlinePayOnDeliveryMethod`, `SavedCustomerAddress`, `buildSchedulingDays`, `buildSchedulingTimeSlots`, `PAYMENT_METHOD_CONFIG`.
- Produces: 5 focused presentational/interactive components ready to be composed by `public-checkout-view.tsx`.

- [ ] **Step 1: Create `checkout-stepper-footer.tsx`**

Fixed bottom bar (`position: 'fixed', bottom: 0, left: 0, right: 0`) centered to `PUBLIC_STORE_MAX_WIDTH`, rendering:
- 4-dot progress indicator (`activeStep: 0 | 1 | 2 | 3`) with horizontal connector lines turning `primary.main` up to `activeStep`.
- Full-width `<LoadingButton variant="contained" size="large" color="primary">` with `ctaLabel`, `loading`, `disabled`, `onClick`.

- [ ] **Step 2: Create `checkout-step-bag.tsx` (Step 1 — `Sua sacola`)**

Renders:
- Each cart line: square rounded thumbnail (`56x56`) with green edit badge (`onEditNotes(line)`), title + notes caption + formatted line price, remove `X` button, and compact `[trash/minus] qty [+]` controls.
- Centered text button `Adicionar mais itens` (`onAddMoreItems`).
- `Peça também` section (only when `upsellProducts.length > 0`): horizontal scrollable row of up to 8 cards (thumbnail + 2-line name + price, clicking calls `onQuickAddProduct(product)`).
- Totals block: `Subtotal`, `Taxa de entrega` (`(a ser calculado)` when `deliveryFeeResolved === false`, else formatted value / `Grátis`), `Total`.
- `Observações?` `<TextField>` (`orderNotes`, placeholder `Observações sobre o pedido`).
- Inline warning `<Alert>` if `minOrderAmount` is not yet met.

- [ ] **Step 3: Create `checkout-step-delivery.tsx` (Step 2 — `Entrega e agendamento`)**

Renders:
- Compact customer ID card (only when `!isVerifiedCustomer`): Nome + Telefone with `formatPhoneBr` and lookup spinner when fetching saved profile.
- Delivery type selector (`Entrega` / `Retirada`) when both are accepted by store.
- When `deliveryType === 'delivery'`:
  - Full-width outlined button **`Adicionar novo endereço`** (`onOpenAddAddress`).
  - Saved addresses list (`savedAddresses`): each card displays Street + Number, Neighborhood, City - UF, CEP, radio indicator on the right, edit icon (`onEditAddress(addr)`), and delete icon (`onDeleteAddress(addr.id)`).
  - Delivery area quote status (`Alert` if out of area, or subtle fee badge when inside delivery radius).
- Scheduling block (`Agora` vs `Agendar`):
  - Two-option selector (`Agora (~{estimatedMinutes} min)` vs `Agendar`).
  - When `Agendar`: day selector chips/select (`buildSchedulingDays`) + time slot selector (`buildSchedulingTimeSlots`), updating `scheduledFor`.

- [ ] **Step 4: Create `checkout-step-payment.tsx` (Step 3 — `Pagamento`)**

Renders:
- Selectable cards with radio indicator for all available payment options:
  - PIX Online (if `store.acceptOnlinePix && store.pixKey`)
  - Methods on delivery (`store.paymentMethodsOnDelivery`) with `PaymentMethodIcon` and `PaymentBrandLogos`.
- Conditional `Troco para quanto?` `<TextField>` when `paymentMethod === 'cash'`.

- [ ] **Step 5: Create `checkout-step-summary.tsx` (Step 4 — `Resumo do pedido`)**

Renders the exact clean summary layout from Reference Screenshot 3:
- 4 icon-prefixed info rows (each with subtle `Alterar` link to jump back to its step):
  1. `Entrega` (selected address lines or store pickup address)
  2. `Tempo de entrega` (`{estimatedMinutes} min` or formatted `Agendado: dd/MM às HH:mm`)
  3. `Pagamento` (selected payment label + troco if applicable)
  4. `Suas informações` (`customerName` + `customerPhone`)
- `Itens do pedido`: `(qty) Product Name` + right-aligned line price (plus notes caption if present).
- Financial summary at bottom: `Subtotal`, `Taxa de entrega`, `Total`.

- [ ] **Step 6: Run lint & typecheck on all 5 new files**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/public-store/checkout/ && ./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/checkout/ && ./node_modules/.bin/tsc --noEmit
```
Expected: 0 errors, 0 warnings.

- [ ] **Step 7: Commit**

```bash
git add src/sections/public-store/checkout/
git commit -m "feat(checkout): create 4-step checkout subcomponents and progress footer"
```

---

### Task 7: Wire 4-Step Checkout Orchestrator (`public-checkout-view.tsx`) & Final Verification Gate

**Files:**
- Modify: `src/sections/public-store/view/public-checkout-view.tsx`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

**Interfaces:**
- Consumes: All 5 components from Task 6, `CheckoutAddressPickerDialog` (Task 5), `removePublicCustomerAddress` (Task 5), `validateSchedulingSelection` (Task 5), `placeOnlineOrderCf` with `scheduledFor` (Task 1).

- [ ] **Step 1: Refactor `public-checkout-view.tsx` into the 4-step orchestrator**

1. Add `activeStep` state (`0 | 1 | 2 | 3`, starting at `0` — `Sua sacola`).
2. Add scheduling state: `scheduleMode: 'now' | 'scheduled'` (`'now'` default) and `scheduledFor: string` (`''` default).
3. Add item-notes edit dialog state (`editingLine: PublicCartLine | null`) so clicking the green pencil on any bag item edits its observation cleanly.
4. Add address edit/delete handlers:
   - `editingAddress` state passed to `CheckoutAddressPickerDialog`
   - `handleDeleteSavedAddress(addressId)` calling `removePublicCustomerAddress` and updating `savedAddresses` / `selectedAddressId`.
5. Compute `upsellProducts`: `store.products.filter((p) => !cart.lines.some((l) => l.productId === p.id)).slice(0, 8)`.
6. Step navigation handlers (`handleNextStep`, `handleBackStep`):
   - Step 0 → Step 1: requires `cart.lines.length > 0` and `minOrderAmount` met.
   - Step 1 → Step 2: validates Name + Phone, address within delivery area (if `delivery`), and `validateSchedulingSelection` (if `scheduled`).
   - Step 2 → Step 3: validates payment method (and `cashChangeFor >= total` if provided).
   - Step 3 → `handleSubmitOrder()`: passes `scheduledFor: scheduleMode === 'scheduled' ? scheduledFor : undefined` to `placeOnlineOrderCf`.
7. Preserve `isTableMode` flow without regressions.
8. Scroll to top (`window.scrollTo({ top: 0, behavior: 'smooth' })`) on step changes.

- [ ] **Step 2: Add checkout step i18n keys in `pt`, `en`, and `es` `common.json`**

Add step titles (`Sua sacola`, `Entrega e agendamento`, `Pagamento`, `Resumo do pedido`), CTAs (`Continuar para Endereço`, `Continuar para Pagamento`, `Continuar para Resumo`, `Finalizar Pedido`), and scheduling labels.

- [ ] **Step 3: Run full verification gate**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/public-store/view/public-checkout-view.tsx && ./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/view/public-checkout-view.tsx src/sections/public-store/checkout/ src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/checkout-address-picker-dialog.tsx src/sections/public-store/public-store-validation.ts src/sections/public-store/order-progress-stepper.tsx src/sections/pos/view/online-order-list-view.tsx src/sections/pos/online-order-kanban/ && ./node_modules/.bin/tsc --noEmit && npx vitest run src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts src/sections/public-store/__tests__/public-store-validation.test.ts
```
Expected: 0 ESLint errors, 0 warnings, 0 TypeScript errors, all Vitest suites PASS.

- [ ] **Step 4: Commit**

```bash
git add src/sections/public-store/view/public-checkout-view.tsx src/locales/langs/
git commit -m "feat(checkout): wire 4-step checkout wizard with scheduling and upsell"
```

---

## Post-Implementation Checklist

- Verify `/p/super-acai`: clicking any product card opens fullscreen modal; items in bag show highlighted border + qty badge; no inline `Adicionar` button.
- Verify `/p/super-acai/checkout`: 4 steps with progress dots, `Peça também`, `Usar minha localização`, `Agora` vs `Agendar`, payment selection, and summary screen.
- Verify `/dashboard/pos/online-orders`: 4 equal-width full-height columns (`Em análise | Em preparo | Pronto | Em entrega`), `Hoje | Agendado` tabs only, bell plays every 6s only while `Em análise` has orders and stops immediately when muted or emptied.
- Deploy updated Cloud Functions (`firebase deploy --only functions:placeOnlineOrder,functions:updateOnlineOrderStatus,functions:getPublicOrderStatus`) when ready for production/staging.
