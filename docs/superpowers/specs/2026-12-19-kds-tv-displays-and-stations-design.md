# KDS TV/Tablet Displays & Praças (Cozinha, Retirada e Entregadores) — Design Spec

**Date:** 2026-12-19
**Status:** Draft for review
**Scope:** Chromeless TV/tablet displays (`/pos/display`) for Kitchen Stations (Praças), Pickup/Counter (Retirada), and Delivery Drivers (Entregadores), plus Praças configuration, KDS management launcher, and reliable Web Audio alerts.

---

## 1. Context & Problem

Today `/dashboard/pos/kitchen` (`KitchenKdsView`) renders inside `DashboardLayout` (sidebar + header + KPI cards), which works for management overview but wastes screen space on kitchen TVs, tablets, pickup monitors, and delivery driver TVs. In addition:

1. **No dedicated TV/tablet mode:** There is no chromeless full-viewport display for kitchen production, customer pickup (`EM PREPARO` / `PRONTO`), or delivery drivers (`EM PREPARO` / `PRONTO PARA COLETA` / `EM ROTA`).
2. **No kitchen stations (Praças):** All orders land in a single undifferentiated queue; restaurants cannot split categories across monitors (e.g., `Cozinha`, `Açaí / Bar`, `Expedição`) or chain one station into another before marking an order `ready`.
3. **KDS status jump:** `KitchenKdsView.handleAdvanceOrder` currently skips `ready` and moves `preparing` directly to `out_for_delivery` or `delivered`, bypassing the `ready` stage used by the order Kanban (`/dashboard/pos/online-orders`) and required by Pickup and Delivery TVs.
4. **Unreliable audio alerts:** `playKitchenBell` creates a fresh `AudioContext` on every order arrival without autoplay unlock, persistent context reuse, audio state feedback, or a test sound action.

---

## 2. Goals & Non-Goals

### Goals
- Provide a chromeless, authenticated route `/pos/display` (no sidebar, no ERP header) supporting 3 monitor modes via a top-bar switcher and URL query params (`?mode=kitchen|pickup|delivery&station=<id>`):
  1. **Cozinha / Praça** (light high-contrast ticket board with FIFO vertical cards, checkable items, print ticket button, font scale `A-`/`A+`, column count selector, and live queue counters).
  2. **Retirada (TV / Balcão)** (dark high-visibility 2-column TV display: `EM PREPARO` and `PRONTO`, showing order code and customer name when present, with sound + visual highlight alert when an order becomes `PRONTO`).
  3. **Entregadores (TV — Motoboys)** (dark high-visibility 3-column TV display for `delivery` orders: `EM PREPARO`, `PRONTO PARA COLETA`, and `EM ROTA`, read-only with sound + highlight alert when ready for pickup).
- Persist the selected monitor mode and station per device in `localStorage` so each TV/tablet opens directly into its assigned role.
- Allow configuring **Praças** (`enterprise.kitchenStations`) directly from `/dashboard/pos/kitchen` (by product categories, all items, or handoff-only from previous stations) with optional `nextStationId` routing — while keeping `/dashboard/pos/online-orders` showing only `Em preparo` and `Pronto`.
- Provide a button in `/dashboard/pos/kitchen` to launch `/pos/display` in a new tab (with quick shortcuts for Cozinha, Retirada, and Entregadores).
- Fix KDS completion to transition `preparing` → `ready` via `updateOnlineOrderStatusCf`.
- Replace ad-hoc audio with a reliable singleton Web Audio module (`kitchen-audio.ts`) with autoplay unlock banner, distinct chimes (`new_order` vs `order_ready`), optional PT-BR voice callout on Retirada, and a "Testar som" button.

### Non-Goals
- Public/unauthenticated TV URLs with PIN or secret tokens (all display screens use standard ERP `AuthGuard` + `ClaimsGuard` + `PermissionGuard('pos')`).
- Interactive status-change buttons on Pickup or Delivery TVs (both are strictly read-only TV monitors).
- New Firestore top-level/subcollections or `firestore.rules` changes (Praças are stored on `enterprises/{enterpriseId}` following `orderTicketConfig`, and station progress is stored on `onlineOrders/{id}` which already grants `update` to `pos` and `tables`).
- Driver assignment/dispatch CRUD (out of scope for this slice).

---

## 3. Data Model

### 3.1 Enterprise Praças Configuration (`src/sections/pos/kitchen/kitchen-station-domain.ts` & `src/api/firestore/platform.ts`)

Stored on `enterprises/{enterpriseId}` as `kitchenStations?: KitchenStationConfig[]`:

```ts
export type KitchenStationEntryMode = 'all' | 'categories' | 'handoff_only';

export type KitchenStationConfig = {
  id: string;
  name: string;
  color: string; // hex or semantic token, e.g. '#FF9800', '#22C55E', '#8B5CF6'
  entryMode: KitchenStationEntryMode;
  categoryNames: string[]; // matched against Product.category when entryMode === 'categories'
  nextStationId: string | null; // null => marks order fulfillmentStatus = 'ready'
  active: boolean;
  sortOrder: number;
};
```

**Default fallback:** When `enterprise.kitchenStations` is empty or undefined, `getEffectiveKitchenStations(config)` returns a single virtual station:
```ts
{
  id: 'default',
  name: 'Cozinha',
  color: '#FF9800',
  entryMode: 'all',
  categoryNames: [],
  nextStationId: null,
  active: true,
  sortOrder: 0,
}
```
This guarantees zero friction for tenants that have not configured multiple stations yet.

**Cycle prevention:** `validateKitchenStations(stations)` rejects any `nextStationId` that points to itself, points to a non-existent/inactive station, or forms a cycle (`A -> B -> A`).

### 3.2 Per-Order Station Progress (`src/api/firestore/online-orders.ts`)

Optional field on `OnlineOrder`:

```ts
export type KitchenStationOrderProgress = {
  status: 'pending' | 'done';
  doneAt?: string;
  checkedItemKeys?: string[]; // e.g. ["0", "2"] for item indexes checked on this station
};

// Added to OnlineOrder:
kitchenStationProgress?: Record<string, KitchenStationOrderProgress>;
```

Firestore update helper in `src/api/firestore/online-orders.ts`:
- `updateOnlineOrderKitchenProgress(enterpriseId, orderId, kitchenStationProgress)` updates `kitchenStationProgress` and `updatedAt` on `enterprises/{enterpriseId}/onlineOrders/{orderId}` directly via `updateDoc`.
- Because `firestore.rules` already allows `update` on `onlineOrders` for `erpHasPerm(enterpriseId, 'pos') || erpHasPerm(enterpriseId, 'tables')`, no rules deployment is required.

---

## 4. Station Routing Engine (`kitchen-station-domain.ts`)

Pure, unit-tested domain functions:

1. **`resolveOrderStationItems(order, station, productCategoryById)`**
   - Returns the list of `{ item, originalIndex }` from `order.items` that belong to `station`:
     - `entryMode === 'all'` or `entryMode === 'handoff_only'`: all items in the order.
     - `entryMode === 'categories'`: items whose product's `category` (looked up via `productCategoryById[item.productId]`, normalized trim/lowercase) is in `station.categoryNames`. If an item's product has no category or is not found, it is matched only by stations with `entryMode === 'all'` (or fallback first active non-handoff station if no station matches any item in the order, so no order is ever silently orphaned).

2. **`getApplicableStationsForOrder(order, stations, productCategoryById)`**
   - Entry stations: active stations with `entryMode !== 'handoff_only'` that have at least 1 matching item in the order.
   - If zero entry stations match (e.g., uncategorized product while all stations filter by category), fallback to the first active non-handoff station so the order never disappears from the kitchen.
   - Transitive handoff stations: any active station reachable via `nextStationId` from an applicable entry station.

3. **`isOrderVisibleInStation(order, station, stations, productCategoryById)`**
   - Requires `order.status !== 'rejected' && order.status !== 'cancelled'` and `order.fulfillmentStatus === 'accepted' || order.fulfillmentStatus === 'preparing'`.
   - Requires `order.kitchenStationProgress?.[station.id]?.status !== 'done'`.
   - Requires `station` to be in `getApplicableStationsForOrder(...)`.
   - **Upstream gate (for handoff / chained stations):** If one or more applicable stations have `nextStationId === station.id`, the order becomes visible in `station` only after **all** those applicable upstream stations have `status === 'done'`.
   - Orders are sorted FIFO by `getOrderArrivalIso(order)` (or latest upstream `doneAt` when entering a downstream station, falling back to arrival time).

4. **`computeStationCompletionPlan(order, stationId, stations, productCategoryById)`**
   - Produces the updated `kitchenStationProgress` map marking `stationId` as `{ status: 'done', doneAt: nowIso }`.
   - Computes `shouldMarkOrderReady: boolean`: `true` when **every** station in `getApplicableStationsForOrder(...)` has `status === 'done'` in the updated progress map (which naturally holds when the final station with `nextStationId === null` finishes, and also handles parallel stations like `Cozinha` + `Bar` both finishing before the order becomes `ready`).
   - When `shouldMarkOrderReady` is `true`, the UI first persists `kitchenStationProgress` and then invokes `updateOnlineOrderStatusCf(enterpriseId, order.id, 'ready')` so `readyAt`, Kanban, TVs, and WhatsApp notifications stay consistent.

---

## 5. UI Architecture & Screens

### 5.1 Route & Layout (`src/routes/sections/pos-display.tsx`, `src/routes/sections/index.tsx`, `src/routes/paths.ts`)

- New top-level route `/pos/display` outside `DashboardLayout`, wrapped in:
  ```tsx
  AuthGuard -> ClaimsGuard -> PermissionGuard(permission="pos") -> Suspense -> PosDisplayPage
  ```
- Path constant: `paths.posDisplay.root` (`'/pos/display'`), plus helper `paths.posDisplay.mode(mode, stationId?)`.
- Device preference persistence in `localStorage` under `erp.posDisplay.prefs.v1.<enterpriseId>`:
  ```ts
  type PosDisplayPrefs = {
    mode: 'kitchen' | 'pickup' | 'delivery';
    stationId: string;
    columns: 3 | 4 | 5;
    fontScale: number; // 0.85 to 1.35, step 0.1
    soundEnabled: boolean;
    voiceEnabled: boolean; // Retirada TV PT-BR speech announcement
    targetMinutes: number; // SLA minutes for kitchen timer
  };
  ```
- URL query params (`?mode=...&station=...`) override stored prefs on load and update stored prefs when changed via the top-bar dropdown.

### 5.2 KDS Management Enhancements (`/dashboard/pos/kitchen`)

- Add two action buttons in `CustomBreadcrumbs.action` of `KitchenKdsView`:
  1. **"Praças"** (`Button` outlined): opens `KitchenStationsDialog` to create, edit, reorder, or deactivate Praças, selecting categories from `listProductCategories(enterpriseId)` and destination (`Marcar como Pronto` or another Praça), saving via `updateEnterpriseSettings(enterpriseId, { kitchenStations })`.
  2. **"Tela TV / Tablet"** (`Button` contained with dropdown menu):
     - `Cozinha (Praça)` → opens `/pos/display?mode=kitchen` in `_blank`
     - `Retirada (TV / Balcão)` → opens `/pos/display?mode=pickup` in `_blank`
     - `Entregadores (TV)` → opens `/pos/display?mode=delivery` in `_blank`
- Add **"Testar som"** icon button beside the sound toggle and migrate `KitchenKdsView` to `kitchen-audio.ts`.
- Fix `handleAdvanceOrder` in `KitchenKdsView`: `accepted` → `preparing`, and `preparing` → `ready` (no longer skipping `ready`).

### 5.3 Chromeless Display Shell (`PosDisplayView`)

Full-viewport (`100vw`, `100dvh`, `overflow: hidden`) flex column:
- **Top Bar (52px):**
  - Theme adapts to mode: **light** (`#F9FAFB` bar / `#FFFFFF` cards) for `kitchen`, **dark** (`#0F171E` background / `#161F28` columns) for `pickup` and `delivery`.
  - Left: Monitor selector dropdown listing all active Praças (with colored dot, e.g. `• Cozinha`, `• Bar / Açaí`) + divider + `Retirada` + `Entregadores`, followed by enterprise name (`enterprise.name`).
  - Right:
    - If `mode === 'kitchen'`: queue summary (`X na praça` + `+Y na fila` when `orders.length > columns`), column toggle (`3` / `4` / `5`), font size `A-` / `A+`.
    - If `mode === 'pickup'`: voice announcement toggle icon (`Voz ativa / inativa`).
    - All modes: Sound toggle + "Testar som" button + **Tela cheia** toggle (`document.documentElement.requestFullscreen` / `exitFullscreen`).
- **Autoplay Unlock Banner (conditional):**
  - Rendered right below the top bar only when `soundEnabled === true` and `getAudioUnlockState() === 'suspended'`.
  - Full-width clickable strip: *"Som aguardando ativação do navegador — clique em qualquer lugar ou aqui para ativar os alertas sonoros"*. Disappears immediately once `AudioContext` resumes.

### 5.4 Mode 1: Cozinha / Praça (`KitchenStationBoard`)
- Horizontal CSS grid of `columns` (3, 4, or 5) full-height cards filling the remaining viewport height (`1fr`), with horizontal scroll or "+Y na fila" indicator for overflow.
- **Each Ticket Card:**
  - Left accent border (`4px solid`) by channel: purple (`#7C3AED`) for `table`, blue (`#0284C7`) for `delivery`, orange (`#EA580C`) for `pickup`.
  - **Header:**
    - Primary title (`Mesa 1` for table orders, `#CODE` for delivery/pickup) + live elapsed timer badge on the right (`MM:SS` in green/amber/red based on SLA).
    - Subtitle: arrival time (`HH:mm`), channel chip (`Mesa` / `Delivery` / `Retirada`), and waiter name or customer name.
  - **Scrollable Item List:**
    - Large touch-friendly row per item with circular check icon (`CheckCircle` / `RadioButtonUnchecked`), bold quantity (`1x`), item name (strikethrough + muted when checked), complements list, and highlighted item notes (`warning` tint).
    - Clicking an item toggles its checked state locally and persists `checkedItemKeys` to `kitchenStationProgress` (debounced/optimistic) so tablets/reloads stay synced.
    - Order-level `order.notes` pinned in a soft warning box below items if present.
  - **Sticky Card Footer:**
    - Print icon button (`OrderTicketPrintDialog` with `kitchen` profile).
    - Full-width green **"Concluir"** button (shows `"Enviar para <Próxima Praça>"` when `nextStationId` is set, or `"Concluir"` when moving to `Pronto`).

### 5.5 Mode 2: Retirada TV (`PickupDisplayBoard`)
- Dark high-contrast 2-column grid (`1fr 1fr`, `gap: 20px`, padding `16px`):
  - **Left Column:** Header `#F5B742` (amber) with bold dark text **`EM PREPARO`** + count badge.
    - Shows `pickup` orders with `fulfillmentStatus === 'accepted' || fulfillmentStatus === 'preparing'`.
  - **Right Column:** Header `#38D399` (emerald) with bold dark text **`PRONTO`** + count badge.
    - Shows `pickup` orders with `fulfillmentStatus === 'ready'`, sorted newest-ready first (`readyAt` desc).
- **Order Card Content:**
  - Large order code (`#042`) + prominent **customer name** when non-empty (e.g., `Maria Silva`). If no customer name is present, displays the order code centered and oversized.
  - Newly ready orders (entered `PRONTO` within the last 12 seconds) display a glowing green pulse border and a temporary top callout banner (`Pedido #042 — Maria Silva está PRONTO!`).
- **Empty State:** Subtle `"Nenhum pedido"` text matching the reference dark TV design.

### 5.6 Mode 3: Entregadores TV (`DeliveryDisplayBoard`)
- Dark high-contrast 3-column grid (`1fr 1.25fr 0.85fr`, `gap: 16px`, padding `16px`) filtered strictly to `order.deliveryType === 'delivery'`:
  - **Column 1 — `EM PREPARO` (amber `#F5B742`):** `accepted` / `preparing` orders — shows code, neighborhood/short address, elapsed time.
  - **Column 2 — `PRONTO PARA COLETA` (emerald `#38D399`):** `ready` orders (sorted oldest-ready first so longest-waiting delivery goes out first) — shows large code, customer name, **address / neighborhood**, payment indicator (`Pago online` vs `Cobrar na entrega` + method), and wait timer since `readyAt`. Newly ready cards pulse green for 12s and trigger `order_ready` sound.
  - **Column 3 — `EM ROTA` (sky `#38BDF8`):** `out_for_delivery` orders — compact list showing code, customer/neighborhood, and dispatch time.

---

## 6. Audio System (`src/sections/pos/kitchen/kitchen-audio.ts`)

- **Singleton `AudioContext`:** Lazily created once and reused across all chimes.
- **Autoplay Unlock:**
  - `attachAudioUnlockListeners()` registers one-shot `pointerdown` and `keydown` listeners on `window` that call `ctx.resume()` and notify subscribers of unlock state (`'running' | 'suspended' | 'unsupported'`).
  - `unlockKitchenAudio()` can also be invoked directly from the unlock banner or "Testar som" button.
- **Distinct Synthesized Tones (offline-safe, zero external MP3 assets):**
  - `playNewOrderChime()`: 3-note bright bell (`880Hz → 1108Hz → 1318Hz`) with clean ADSR envelope — audible in noisy kitchens.
  - `playOrderReadyChime()`: 2-note warm chime (`587Hz → 880Hz`, repeated gently) — distinct for Pickup and Delivery TVs.
- **Optional Speech Callout (Retirada TV only):**
  - `announcePickupReady(code, customerName)`: uses `window.speechSynthesis` (`lang = 'pt-BR'`) when `voiceEnabled` is on, announcing e.g. `"Pedido 042, Maria Silva, pronto para retirada"`. Safely no-ops if unsupported.
- **Diff Detection (No False Alerts on Initial Load):**
  - Pure helper `detectNewlyEnteredIds(prevIds: Set<string> | null, currentIds: string[]): string[]`:
    - Returns `[]` when `prevIds === null` (initial Firestore snapshot).
    - Returns newly appearing IDs on subsequent snapshots (covers new orders arriving in a station, orders handed off from an upstream station, and orders transitioning to `ready`).

---

## 7. Files to Create / Modify

### New Files
- `src/sections/pos/kitchen/kitchen-station-domain.ts` — Praças types, default station, cycle validation, routing engine, visibility & completion planner, pickup/delivery column filters, new-ID diff helper.
- `src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts` — Vitest unit tests covering all domain rules.
- `src/sections/pos/kitchen/kitchen-audio.ts` — Singleton Web Audio engine, autoplay unlock hook/listeners, chimes, and optional PT-BR speech callout.
- `src/sections/pos/kitchen/kitchen-stations-dialog.tsx` — Dialog to manage `enterprise.kitchenStations` (add/edit/reorder/categories/nextStationId).
- `src/sections/pos/kitchen/display/pos-display-view.tsx` — Chromeless `/pos/display` shell (top bar, switcher, fullscreen, audio banner, `localStorage` prefs).
- `src/sections/pos/kitchen/display/kitchen-station-board.tsx` — Light high-contrast kitchen ticket board (print, check items, conclude, font scale, column count).
- `src/sections/pos/kitchen/display/pickup-display-board.tsx` — Dark 2-column Retirada TV (`EM PREPARO` / `PRONTO` + newly ready highlight).
- `src/sections/pos/kitchen/display/delivery-display-board.tsx` — Dark 3-column Entregadores TV (`EM PREPARO` / `PRONTO PARA COLETA` / `EM ROTA`).
- `src/pages/pos/display.tsx` — Page wrapper with `<Helmet>` title.
- `src/routes/sections/pos-display.tsx` — Chromeless authenticated route definition.

### Modified Files
- `src/api/firestore/platform.ts` — Add `kitchenStations?: KitchenStationConfig[]` to `Enterprise`, `mapEnterprise`, and `updateEnterpriseSettings`.
- `src/api/firestore/online-orders.ts` — Add `kitchenStationProgress` to `OnlineOrder` + `mapOnlineOrder` + `updateOnlineOrderKitchenProgress`.
- `src/routes/paths.ts` — Add `posDisplay` path helper.
- `src/routes/sections/index.tsx` — Mount `...posDisplayRoutes`.
- `src/sections/pos/kitchen/view/kitchen-kds-view.tsx` — Add "Praças" & "Tela TV / Tablet" buttons, "Testar som", migrate to `kitchen-audio.ts`, fix `preparing` → `ready` transition.
- `src/locales/langs/{pt,en,es}/common.json` — Add i18n keys for new labels if needed.

---

## 8. Error Handling & Edge Cases

- **Uncategorized products:** If a restaurant configures category-filtered stations and a product has no category (or a category not assigned to any station), the order falls back to the first active non-handoff station so no order is ever lost.
- **Deleted/renamed station in `localStorage`:** If the stored `stationId` is no longer active, `/pos/display` silently falls back to the first active station.
- **Offline resilience:** `updateOnlineOrderKitchenProgress` uses Firestore client SDK (IndexedDB offline-first). `updateOnlineOrderStatusCf` requires network; if offline, shows a translated `toast.error` via `getFirebaseErrorMessage` and preserves the card until retried.
- **Browser audio policy:** If autoplay is blocked on page load, the top unlock banner makes audio activation one click away and never throws uncaught errors.

---

## 9. Verification Plan

1. Unit tests via `npx vitest run src/sections/pos/kitchen/__tests__/kitchen-station-domain.test.ts src/sections/pos/kitchen/__tests__/kitchen-kds-domain.test.ts`.
2. ESLint zero-warnings (`./node_modules/.bin/eslint --max-warnings=0 <changed files>`).
3. TypeScript strict check (`./node_modules/.bin/tsc --noEmit`).
4. Manual smoke check on `/dashboard/pos/kitchen` and `/pos/display` across all 3 modes (Cozinha/Praça, Retirada, Entregadores), verifying fullscreen, sound test, station handoff, and Kanban sync.
