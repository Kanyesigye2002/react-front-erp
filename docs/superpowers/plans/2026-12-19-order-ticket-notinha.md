# Notinha (Cupom Não Fiscal) & Online Orders Print Buttons Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a configurable thermal non-fiscal order ticket ("Notinha") with two profiles (`delivery` and `kitchen`) in `/dashboard/account/fiscal`, a single shared 80mm/58mm renderer, and split `/dashboard/pos/online-orders` actions into two buttons (**Imprimir Pedido** and **Nota Fiscal**).

**Architecture:** Persist `orderTicketConfig` on `enterprises/{enterpriseId}` using existing `updateEnterpriseSettings`. A pure `OrderTicketRenderer` component powers both the live preview in `/dashboard/account/fiscal` and the `OrderTicketPrintDialog` (supporting single-way or dual-way printing with thermal page break) in `/dashboard/pos/online-orders`. `ReceiptDialog` gains an optional `onIssueNfce` header action so the **Nota Fiscal** button can issue and print NFC-e directly from `/dashboard/pos/online-orders`.

**Tech Stack:** React 18, TypeScript (strict), MUI 5, Vitest, Firestore (`src/api/firestore/platform.ts`), `qrcode.react`, i18next (`pt`, `en`, `es`).

## Global Constraints

- Follow `perfectionist/sort-imports` and `perfectionist/sort-named-imports` (`order: 'asc', type: 'line-length'`) and `@typescript-eslint/consistent-type-imports`.
- After every `.ts`/`.tsx` task, run:
  1. `./node_modules/.bin/eslint --fix <changed_files>`
  2. `./node_modules/.bin/eslint --max-warnings=0 <changed_files>`
  3. `./node_modules/.bin/tsc --noEmit`
- Default UI language is `pt`; add all new i18n keys to `src/locales/langs/pt/common.json`, `en/common.json`, and `es/common.json`.
- Never alter `firestore.rules` (reuses `enterprises/{enterpriseId}` settings update permissions).
- Thermal print CSS for Notinha must scope to `#order-ticket-print-area` so it never collides with `#receipt-print-area` in `ReceiptDialog`.

---

### Task 1: Domain Config, Defaults, Helpers, Sample Orders & `Enterprise` Type

**Files:**
- Create: `src/sections/pos/order-ticket/order-ticket-config.ts`
- Create: `src/sections/pos/order-ticket/order-ticket-config.test.ts`
- Create: `src/sections/pos/order-ticket/order-ticket-sample-orders.ts`
- Modify: `src/api/firestore/platform.ts:125-135`, `src/api/firestore/platform.ts:340-355`, `src/api/firestore/platform.ts:628-646`

**Interfaces:**
- Produces in `order-ticket-config.ts`:
  - `OrderTicketPaperWidth`, `OrderTicketPrintMode`, `OrderTicketProfileKey`, `OrderTicketSectionId`, `OrderTicketSectionsConfig`, `OrderTicketProfileConfig`, `OrderTicketConfig`
  - `DEFAULT_SECTION_ORDER`, `FIXED_TOP_SECTIONS`, `FIXED_BOTTOM_SECTIONS`, `DEFAULT_ORDER_TICKET_CONFIG`
  - `resolveOrderTicketConfig(raw?: Partial<OrderTicketConfig> | null): OrderTicketConfig`
  - `getDefaultProfileConfig(profile: OrderTicketProfileKey): OrderTicketProfileConfig`
  - `reorderMiddleSections(order: OrderTicketSectionId[], sectionId: OrderTicketSectionId, direction: 'up' | 'down'): OrderTicketSectionId[]`
  - `countActiveSectionFields(sectionId: OrderTicketSectionId, sections: OrderTicketSectionsConfig): { active: number; total: number }`
- Produces in `order-ticket-sample-orders.ts`:
  - `SAMPLE_TICKET_ORDERS: Record<'delivery' | 'pickup' | 'table', OnlineOrder>`
- Produces in `src/api/firestore/platform.ts`:
  - `Enterprise.orderTicketConfig?: OrderTicketConfig`
  - `updateEnterpriseSettings` accepts `orderTicketConfig?: OrderTicketConfig`

- [ ] **Step 1: Write the failing unit tests**

Create `src/sections/pos/order-ticket/order-ticket-config.test.ts`:

```ts
import { it, expect, describe } from 'vitest';

import {
  DEFAULT_SECTION_ORDER,
  reorderMiddleSections,
  getDefaultProfileConfig,
  resolveOrderTicketConfig,
  countActiveSectionFields,
} from './order-ticket-config';

// ----------------------------------------------------------------------

describe('order-ticket-config', () => {
  it('returns complete defaults when raw config is undefined or null', () => {
    const cfg = resolveOrderTicketConfig(undefined);

    expect(cfg.paperWidth).toBe('80mm');
    expect(cfg.defaultPrintMode).toBe('both');
    expect(cfg.fontWeight).toBe('bold');
    expect(cfg.highlightInverted).toBe(true);
    expect(cfg.profiles.delivery.sectionOrder).toEqual(DEFAULT_SECTION_ORDER);
    expect(cfg.profiles.delivery.sections.totals.enabled).toBe(true);
    expect(cfg.profiles.delivery.sections.payment.enabled).toBe(true);
    expect(cfg.profiles.delivery.sections.items.showUnitPrices).toBe(true);

    expect(cfg.profiles.kitchen.sections.totals.enabled).toBe(false);
    expect(cfg.profiles.kitchen.sections.payment.enabled).toBe(false);
    expect(cfg.profiles.kitchen.sections.items.showUnitPrices).toBe(false);
    expect(cfg.profiles.kitchen.sections.items.showItemNotes).toBe(true);
  });

  it('merges partial overrides without losing unspecified defaults', () => {
    const cfg = resolveOrderTicketConfig({
      paperWidth: '58mm',
      profiles: {
        delivery: {
          sectionOrder: ['header', 'items', 'customer', 'fulfillment', 'totals', 'payment', 'footer', 'qr'],
          sections: {
            ...getDefaultProfileConfig('delivery').sections,
            qr: { enabled: true, qrMode: 'maps' },
          },
        },
        kitchen: getDefaultProfileConfig('kitchen'),
      },
    });

    expect(cfg.paperWidth).toBe('58mm');
    expect(cfg.defaultPrintMode).toBe('both');
    expect(cfg.profiles.delivery.sections.qr).toEqual({ enabled: true, qrMode: 'maps' });
    expect(cfg.profiles.delivery.sectionOrder[1]).toBe('items');
  });

  it('reorders middle sections while keeping header first and footer/qr last', () => {
    const initial = [...DEFAULT_SECTION_ORDER];

    // Move customer down (index 1 -> 2)
    const movedDown = reorderMiddleSections(initial, 'customer', 'down');
    expect(movedDown).toEqual([
      'header',
      'fulfillment',
      'customer',
      'items',
      'totals',
      'payment',
      'footer',
      'qr',
    ]);

    // Cannot move first middle section above header
    expect(reorderMiddleSections(initial, 'customer', 'up')).toEqual(initial);

    // Cannot move last middle section below footer
    expect(reorderMiddleSections(initial, 'payment', 'down')).toEqual(initial);

    // Fixed sections do not move
    expect(reorderMiddleSections(initial, 'header', 'down')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'footer', 'up')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'qr', 'up')).toEqual(initial);
  });

  it('counts active fields per section accurately', () => {
    const delivery = getDefaultProfileConfig('delivery').sections;
    const kitchen = getDefaultProfileConfig('kitchen').sections;

    expect(countActiveSectionFields('customer', delivery)).toEqual({ active: 2, total: 2 });
    expect(countActiveSectionFields('customer', kitchen)).toEqual({ active: 1, total: 2 });
    expect(countActiveSectionFields('items', kitchen)).toEqual({ active: 5, total: 6 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `yarn test src/sections/pos/order-ticket/order-ticket-config.test.ts`
Expected: FAIL with module `./order-ticket-config` not found.

- [ ] **Step 3: Implement `order-ticket-config.ts`**

Create `src/sections/pos/order-ticket/order-ticket-config.ts`:

```ts
export type OrderTicketPaperWidth = '80mm' | '58mm';
export type OrderTicketPrintMode = 'both' | 'delivery' | 'kitchen';
export type OrderTicketProfileKey = 'delivery' | 'kitchen';

export type OrderTicketSectionId =
  | 'header'
  | 'customer'
  | 'fulfillment'
  | 'items'
  | 'totals'
  | 'payment'
  | 'footer'
  | 'qr';

export type OrderTicketSectionsConfig = {
  header: {
    enabled: boolean;
    showNonFiscalBanner: boolean;
    showStoreName: boolean;
    showOrderTypeBadge: boolean;
    showCodeBadge: boolean;
    showCreatedAt: boolean;
    showWaiterInfo: boolean;
  };
  customer: {
    enabled: boolean;
    showName: boolean;
    showPhone: boolean;
  };
  fulfillment: {
    enabled: boolean;
    showType: boolean;
    showAddress: boolean;
    showEstimate: boolean;
    showTableNumber: boolean;
  };
  items: {
    enabled: boolean;
    showComplements: boolean;
    showUnitPrices: boolean;
    showItemNotes: boolean;
    showItemCount: boolean;
    showOrderNotes: boolean;
  };
  totals: {
    enabled: boolean;
    showSubtotal: boolean;
    showDeliveryFee: boolean;
    showTotal: boolean;
  };
  payment: {
    enabled: boolean;
    showMethod: boolean;
    showPaymentStatusBanner: boolean;
    showChangeFor: boolean;
  };
  footer: {
    enabled: boolean;
    customMessage: string;
    showPrintedAt: boolean;
    showWhatsappPromo: boolean;
    whatsappPromoText: string;
  };
  qr: {
    enabled: boolean;
    qrMode: 'tracking' | 'maps';
  };
};

export type OrderTicketProfileConfig = {
  sectionOrder: OrderTicketSectionId[];
  sections: OrderTicketSectionsConfig;
};

export type OrderTicketConfig = {
  paperWidth: OrderTicketPaperWidth;
  defaultPrintMode: OrderTicketPrintMode;
  fontWeight: 'normal' | 'bold';
  highlightInverted: boolean;
  profiles: {
    delivery: OrderTicketProfileConfig;
    kitchen: OrderTicketProfileConfig;
  };
};

// ----------------------------------------------------------------------

export const DEFAULT_SECTION_ORDER: OrderTicketSectionId[] = [
  'header',
  'customer',
  'fulfillment',
  'items',
  'totals',
  'payment',
  'footer',
  'qr',
];

export const FIXED_TOP_SECTIONS: OrderTicketSectionId[] = ['header'];
export const FIXED_BOTTOM_SECTIONS: OrderTicketSectionId[] = ['footer', 'qr'];

const DEFAULT_DELIVERY_SECTIONS: OrderTicketSectionsConfig = {
  header: {
    enabled: true,
    showNonFiscalBanner: true,
    showStoreName: true,
    showOrderTypeBadge: true,
    showCodeBadge: true,
    showCreatedAt: true,
    showWaiterInfo: true,
  },
  customer: {
    enabled: true,
    showName: true,
    showPhone: true,
  },
  fulfillment: {
    enabled: true,
    showType: true,
    showAddress: true,
    showEstimate: true,
    showTableNumber: true,
  },
  items: {
    enabled: true,
    showComplements: true,
    showUnitPrices: true,
    showItemNotes: true,
    showItemCount: true,
    showOrderNotes: true,
  },
  totals: {
    enabled: true,
    showSubtotal: true,
    showDeliveryFee: true,
    showTotal: true,
  },
  payment: {
    enabled: true,
    showMethod: true,
    showPaymentStatusBanner: true,
    showChangeFor: true,
  },
  footer: {
    enabled: true,
    customMessage: '',
    showPrintedAt: true,
    showWhatsappPromo: false,
    whatsappPromoText: 'Peça também pelo nosso cardápio online!',
  },
  qr: {
    enabled: false,
    qrMode: 'tracking',
  },
};

const DEFAULT_KITCHEN_SECTIONS: OrderTicketSectionsConfig = {
  header: {
    enabled: true,
    showNonFiscalBanner: true,
    showStoreName: false,
    showOrderTypeBadge: true,
    showCodeBadge: true,
    showCreatedAt: true,
    showWaiterInfo: true,
  },
  customer: {
    enabled: true,
    showName: true,
    showPhone: false,
  },
  fulfillment: {
    enabled: true,
    showType: true,
    showAddress: false,
    showEstimate: true,
    showTableNumber: true,
  },
  items: {
    enabled: true,
    showComplements: true,
    showUnitPrices: false,
    showItemNotes: true,
    showItemCount: true,
    showOrderNotes: true,
  },
  totals: {
    enabled: false,
    showSubtotal: false,
    showDeliveryFee: false,
    showTotal: false,
  },
  payment: {
    enabled: false,
    showMethod: false,
    showPaymentStatusBanner: false,
    showChangeFor: false,
  },
  footer: {
    enabled: false,
    customMessage: '',
    showPrintedAt: true,
    showWhatsappPromo: false,
    whatsappPromoText: '',
  },
  qr: {
    enabled: false,
    qrMode: 'tracking',
  },
};

export function getDefaultProfileConfig(profile: OrderTicketProfileKey): OrderTicketProfileConfig {
  const base = profile === 'kitchen' ? DEFAULT_KITCHEN_SECTIONS : DEFAULT_DELIVERY_SECTIONS;
  return {
    sectionOrder: [...DEFAULT_SECTION_ORDER],
    sections: {
      header: { ...base.header },
      customer: { ...base.customer },
      fulfillment: { ...base.fulfillment },
      items: { ...base.items },
      totals: { ...base.totals },
      payment: { ...base.payment },
      footer: { ...base.footer },
      qr: { ...base.qr },
    },
  };
}

export const DEFAULT_ORDER_TICKET_CONFIG: OrderTicketConfig = {
  paperWidth: '80mm',
  defaultPrintMode: 'both',
  fontWeight: 'bold',
  highlightInverted: true,
  profiles: {
    delivery: getDefaultProfileConfig('delivery'),
    kitchen: getDefaultProfileConfig('kitchen'),
  },
};

function normalizeSectionOrder(rawOrder?: OrderTicketSectionId[]): OrderTicketSectionId[] {
  const validMiddle = DEFAULT_SECTION_ORDER.filter(
    (id) => !FIXED_TOP_SECTIONS.includes(id) && !FIXED_BOTTOM_SECTIONS.includes(id)
  );
  if (!Array.isArray(rawOrder) || rawOrder.length === 0) {
    return [...DEFAULT_SECTION_ORDER];
  }
  const seen = new Set<OrderTicketSectionId>();
  const orderedMiddle: OrderTicketSectionId[] = [];
  rawOrder.forEach((id) => {
    if (validMiddle.includes(id) && !seen.has(id)) {
      seen.add(id);
      orderedMiddle.push(id);
    }
  });
  validMiddle.forEach((id) => {
    if (!seen.has(id)) orderedMiddle.push(id);
  });
  return [...FIXED_TOP_SECTIONS, ...orderedMiddle, ...FIXED_BOTTOM_SECTIONS];
}

function mergeProfile(
  profile: OrderTicketProfileKey,
  raw?: Partial<OrderTicketProfileConfig> | null
): OrderTicketProfileConfig {
  const fallback = getDefaultProfileConfig(profile);
  if (!raw || typeof raw !== 'object') return fallback;
  const s = (raw.sections ?? {}) as Partial<OrderTicketSectionsConfig>;
  return {
    sectionOrder: normalizeSectionOrder(raw.sectionOrder),
    sections: {
      header: { ...fallback.sections.header, ...(s.header ?? {}) },
      customer: { ...fallback.sections.customer, ...(s.customer ?? {}) },
      fulfillment: { ...fallback.sections.fulfillment, ...(s.fulfillment ?? {}) },
      items: { ...fallback.sections.items, ...(s.items ?? {}) },
      totals: { ...fallback.sections.totals, ...(s.totals ?? {}) },
      payment: { ...fallback.sections.payment, ...(s.payment ?? {}) },
      footer: { ...fallback.sections.footer, ...(s.footer ?? {}) },
      qr: { ...fallback.sections.qr, ...(s.qr ?? {}) },
    },
  };
}

export function resolveOrderTicketConfig(
  raw?: Partial<OrderTicketConfig> | null
): OrderTicketConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_ORDER_TICKET_CONFIG,
      profiles: {
        delivery: getDefaultProfileConfig('delivery'),
        kitchen: getDefaultProfileConfig('kitchen'),
      },
    };
  }

  return {
    paperWidth: raw.paperWidth === '58mm' ? '58mm' : '80mm',
    defaultPrintMode:
      raw.defaultPrintMode === 'delivery' ||
      raw.defaultPrintMode === 'kitchen' ||
      raw.defaultPrintMode === 'both'
        ? raw.defaultPrintMode
        : 'both',
    fontWeight: raw.fontWeight === 'normal' ? 'normal' : 'bold',
    highlightInverted: raw.highlightInverted !== false,
    profiles: {
      delivery: mergeProfile('delivery', raw.profiles?.delivery),
      kitchen: mergeProfile('kitchen', raw.profiles?.kitchen),
    },
  };
}

export function reorderMiddleSections(
  order: OrderTicketSectionId[],
  sectionId: OrderTicketSectionId,
  direction: 'up' | 'down'
): OrderTicketSectionId[] {
  if (FIXED_TOP_SECTIONS.includes(sectionId) || FIXED_BOTTOM_SECTIONS.includes(sectionId)) {
    return order;
  }
  const normalized = normalizeSectionOrder(order);
  const idx = normalized.indexOf(sectionId);
  if (idx < 0) return normalized;

  const minIdx = FIXED_TOP_SECTIONS.length;
  const maxIdx = normalized.length - FIXED_BOTTOM_SECTIONS.length - 1;
  const targetIdx = direction === 'up' ? idx - 1 : idx + 1;

  if (targetIdx < minIdx || targetIdx > maxIdx) return normalized;

  const next = [...normalized];
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

export function countActiveSectionFields(
  sectionId: OrderTicketSectionId,
  sections: OrderTicketSectionsConfig
): { active: number; total: number } {
  const sec = sections[sectionId] as Record<string, unknown>;
  const booleanKeys = Object.keys(sec).filter(
    (k) => k !== 'enabled' && typeof sec[k] === 'boolean'
  );
  if (sectionId === 'qr') {
    return { active: sections.qr.enabled ? 1 : 0, total: 1 };
  }
  const active = booleanKeys.filter((k) => Boolean(sec[k])).length;
  return { active, total: booleanKeys.length };
}
```

- [ ] **Step 4: Create `order-ticket-sample-orders.ts`**

Create `src/sections/pos/order-ticket/order-ticket-sample-orders.ts`:

```ts
import type { OnlineOrder } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

const SAMPLE_NOW = '2026-12-19T20:41:00.000Z';

export const SAMPLE_TICKET_ORDERS: Record<'delivery' | 'pickup' | 'table', OnlineOrder> = {
  delivery: {
    id: 'sample-delivery',
    code: 'B-5001',
    status: 'accepted',
    fulfillmentStatus: 'preparing',
    customerName: 'MARIANA EXEMPLO',
    customerPhone: '(11) 90000-0001',
    customerAddress: 'Rua das Laranjeiras, 100 - Jardim Exemplo, Apto 12 bloco B',
    deliveryType: 'delivery',
    deliveryFee: 8,
    paymentMethod: 'cash',
    paymentChannel: 'on_delivery',
    paymentStatus: 'pay_on_delivery',
    items: [
      {
        productId: 'p1',
        productName: 'Pizza grande - 2 sabores',
        productSku: 'PIZ-01',
        unit: 'un',
        qty: 1,
        baseUnitPrice: 52,
        unitPrice: 62,
        lineTotal: 62,
        complements: [
          { groupId: 'g1', groupName: 'Sabores', itemId: 'i1', itemName: 'Meia Calabresa', qty: 1, unitPrice: 0 },
          { groupId: 'g1', groupName: 'Sabores', itemId: 'i2', itemName: 'Meia Marguerita', qty: 1, unitPrice: 0 },
          { groupId: 'g2', groupName: 'Borda', itemId: 'i3', itemName: 'Catupiry', qty: 1, unitPrice: 10 },
        ],
      },
      {
        productId: 'p2',
        productName: 'X-Burger da Casa',
        productSku: 'BUR-01',
        unit: 'un',
        qty: 1,
        baseUnitPrice: 26.9,
        unitPrice: 32.9,
        lineTotal: 32.9,
        complements: [
          { groupId: 'g3', groupName: 'Ponto', itemId: 'i4', itemName: 'Ao ponto', qty: 1, unitPrice: 0 },
          { groupId: 'g4', groupName: 'Adicionais', itemId: 'i5', itemName: 'Bacon', qty: 1, unitPrice: 6 },
        ],
        notes: 'Sem cebola',
      },
      {
        productId: 'p3',
        productName: 'Refrigerante lata',
        productSku: 'REF-01',
        unit: 'un',
        qty: 2,
        unitPrice: 6,
        lineTotal: 12,
      },
    ],
    subtotal: 106.9,
    total: 114.9,
    notes: 'Entregar na portaria',
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
  },
  pickup: {
    id: 'sample-pickup',
    code: 'B-5002',
    status: 'accepted',
    fulfillmentStatus: 'preparing',
    customerName: 'JOÃO EXEMPLO',
    customerPhone: '(11) 90000-0002',
    deliveryType: 'pickup',
    deliveryFee: 0,
    paymentMethod: 'pix',
    paymentChannel: 'online',
    paymentStatus: 'confirmed',
    items: [
      {
        productId: 'p2',
        productName: 'X-Burger da Casa',
        productSku: 'BUR-01',
        unit: 'un',
        qty: 2,
        baseUnitPrice: 26.9,
        unitPrice: 32.9,
        lineTotal: 65.8,
        complements: [
          { groupId: 'g3', groupName: 'Ponto', itemId: 'i4', itemName: 'Ao ponto', qty: 1, unitPrice: 0 },
          { groupId: 'g4', groupName: 'Adicionais', itemId: 'i5', itemName: 'Bacon', qty: 1, unitPrice: 6 },
        ],
      },
      {
        productId: 'p4',
        productName: 'Batata frita',
        productSku: 'BAT-01',
        unit: 'un',
        qty: 1,
        unitPrice: 19.9,
        lineTotal: 19.9,
      },
      {
        productId: 'p3',
        productName: 'Refrigerante lata',
        productSku: 'REF-01',
        unit: 'un',
        qty: 1,
        unitPrice: 6,
        lineTotal: 6,
      },
    ],
    subtotal: 91.7,
    total: 91.7,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
  },
  table: {
    id: 'sample-table',
    code: 'B-5003',
    status: 'accepted',
    fulfillmentStatus: 'preparing',
    customerName: 'ANA',
    customerPhone: '',
    deliveryType: 'table',
    tableNumber: '7',
    waiterName: 'Garçom 3',
    deliveryFee: 0,
    paymentMethod: 'pix',
    paymentChannel: 'on_delivery',
    paymentStatus: 'pay_on_delivery',
    items: [
      {
        productId: 'p2',
        productName: 'X-Burger da Casa',
        productSku: 'BUR-01',
        unit: 'un',
        qty: 1,
        baseUnitPrice: 26.9,
        unitPrice: 32.9,
        lineTotal: 32.9,
        complements: [
          { groupId: 'g3', groupName: 'Ponto', itemId: 'i4', itemName: 'Ao ponto', qty: 1, unitPrice: 0 },
          { groupId: 'g4', groupName: 'Adicionais', itemId: 'i5', itemName: 'Bacon', qty: 1, unitPrice: 6 },
        ],
      },
      {
        productId: 'p4',
        productName: 'Batata frita',
        productSku: 'BAT-01',
        unit: 'un',
        qty: 1,
        unitPrice: 19.9,
        lineTotal: 19.9,
      },
    ],
    subtotal: 52.8,
    total: 52.8,
    createdAt: SAMPLE_NOW,
    updatedAt: SAMPLE_NOW,
  },
};
```

- [ ] **Step 5: Wire `orderTicketConfig` into `src/api/firestore/platform.ts`**

Add `import type { OrderTicketConfig } from 'src/sections/pos/order-ticket/order-ticket-config';` at the top of `src/api/firestore/platform.ts`, add `orderTicketConfig?: OrderTicketConfig;` to `Enterprise`, map `orderTicketConfig: data.orderTicketConfig as OrderTicketConfig | undefined` in `mapEnterpriseDoc`, and include `orderTicketConfig?: OrderTicketConfig` in `updateEnterpriseSettings`'s `data` parameter type.

- [ ] **Step 6: Run tests, ESLint, and TypeScript**

Run:
```bash
yarn test src/sections/pos/order-ticket/order-ticket-config.test.ts
./node_modules/.bin/eslint --fix src/sections/pos/order-ticket/order-ticket-config.ts src/sections/pos/order-ticket/order-ticket-config.test.ts src/sections/pos/order-ticket/order-ticket-sample-orders.ts src/api/firestore/platform.ts
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/order-ticket/order-ticket-config.ts src/sections/pos/order-ticket/order-ticket-config.test.ts src/sections/pos/order-ticket/order-ticket-sample-orders.ts src/api/firestore/platform.ts
./node_modules/.bin/tsc --noEmit
```
Expected: 4/4 tests PASS, 0 ESLint warnings/errors, 0 TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add src/sections/pos/order-ticket/order-ticket-config.ts src/sections/pos/order-ticket/order-ticket-config.test.ts src/sections/pos/order-ticket/order-ticket-sample-orders.ts src/api/firestore/platform.ts
git commit -m "feat(order-ticket): add Notinha config schema, defaults, helpers and Enterprise persistence"
```

---

### Task 2: Thermal Ticket Renderer (`OrderTicketRenderer`)

**Files:**
- Create: `src/sections/pos/order-ticket/order-ticket-renderer.tsx`

**Interfaces:**
- Consumes: `OnlineOrder`, `Enterprise`, `OrderTicketConfig`, `OrderTicketProfileKey`, `OrderTicketSectionId` from Task 1.
- Produces:
  - `export function OrderTicketRenderer(props: { order: OnlineOrder; enterprise?: Enterprise | null; config: OrderTicketConfig; profile: OrderTicketProfileKey; printedAt?: Date }): JSX.Element`

- [ ] **Step 1: Implement `src/sections/pos/order-ticket/order-ticket-renderer.tsx`**

Build the pure thermal ticket component supporting both `80mm` (`302px`) and `58mm` (`220px`) widths, `delivery` and `kitchen` profiles, section ordering from `config.profiles[profile].sectionOrder`, inverted dark blocks when `config.highlightInverted` is true, dashed separators, indented complements, item notes (`Obs.: ...`), order notes (`OBSERVAÇÕES DO PEDIDO`), payment status banners (`COBRAR NA COMANDA`, `PAGO ONLINE`, `PIX ONLINE — AGUARDANDO CONFIRMAÇÃO`, `COBRAR NA ENTREGA` / `COBRAR NA RETIRADA`), footer with custom message & printed timestamp, and optional `QRCodeSVG` (`tracking` or `maps`).

Key visual helpers inside the file:
- `formatBrl(value: number)` → `128,90` (matches Brazilian thermal receipt tabular numbers).
- `resolveOrderTypeHeading(order, profile)`:
  - `table` → `MESA ${order.tableNumber || '-'}`
  - `pickup` → `RETIRADA`
  - `delivery` → `ENTREGA`
- `resolvePaymentBanner(order)`:
  - `deliveryType === 'table'` → `{ title: 'COBRAR NA COMANDA', subtitle: '' }`
  - `paymentChannel === 'online' && paymentStatus === 'confirmed'` → `{ title: 'PAGO ONLINE', subtitle: '(NÃO cobrar na entrega)' }`
  - `paymentChannel === 'online' && paymentStatus === 'awaiting_confirmation'` → `{ title: 'PIX ONLINE', subtitle: 'AGUARDANDO CONFIRMAÇÃO' }`
  - default → `{ title: order.deliveryType === 'pickup' ? 'COBRAR NA RETIRADA' : 'COBRAR NA ENTREGA', subtitle: `Cobrar: R$ ${formatBrl(order.total)}` }`
- `resolveQrValue(order, enterprise, mode)`:
  - `'tracking'` → slug exists ? `${origin}/p/${slug}/pedido/${order.id}` : ''
  - `'maps'` → `order.deliveryType === 'delivery' && order.customerAddress` ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customerAddress)}` : ''

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/order-ticket/order-ticket-renderer.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/order-ticket/order-ticket-renderer.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/order-ticket/order-ticket-renderer.tsx
git commit -m "feat(order-ticket): add pure 80mm/58mm OrderTicketRenderer component"
```

---

### Task 3: Print Dialog (`OrderTicketPrintDialog`)

**Files:**
- Create: `src/sections/pos/order-ticket/order-ticket-print-dialog.tsx`

**Interfaces:**
- Consumes: `OnlineOrder`, `Enterprise`, `OrderTicketPrintMode`, `resolveOrderTicketConfig`, `OrderTicketRenderer` from Tasks 1–2.
- Produces:
  - `export function OrderTicketPrintDialog(props: { open: boolean; onClose: () => void; order: OnlineOrder; enterprise?: Enterprise | null; autoPrint?: boolean; onAutoPrintDone?: () => void }): JSX.Element`

- [ ] **Step 1: Implement `src/sections/pos/order-ticket/order-ticket-print-dialog.tsx`**

Implement:
- Local `mode` state initialized from `config.defaultPrintMode` (`'both' | 'delivery' | 'kitchen'`), synced when `open` changes.
- Top action bar (`ToggleButtonGroup` for **Ambas (Pedido + Cozinha)**, **Pedido / Entregador**, **Cozinha** + **Imprimir** button + close button).
- Print container with `id="order-ticket-print-area"`:
  - Renders `OrderTicketRenderer` for `delivery` when `mode === 'delivery' || mode === 'both'`.
  - When `mode === 'both'`, renders a visual divider on screen and `<Box sx={{ display: 'none', '@media print': { display: 'block', breakAfter: 'page', pageBreakAfter: 'always' } }} />` before rendering `OrderTicketRenderer` for `kitchen`.
  - Injects scoped `<style>` for `@media print` hiding `body *` and showing `#order-ticket-print-area` at `width: ${config.paperWidth}` with `margin: 0; padding: 0`.
- `autoPrint` effect (`window.print()` after 180ms + `afterprint` listener calling `onAutoPrintDone`).
- Keyboard shortcuts while open: `Enter` / `p` triggers `window.print()`.

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/order-ticket/order-ticket-print-dialog.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/order-ticket/order-ticket-print-dialog.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/order-ticket/order-ticket-print-dialog.tsx
git commit -m "feat(order-ticket): add OrderTicketPrintDialog with dual-way thermal print"
```

---

### Task 4: Card "Notinha (Cupom Não Fiscal)" in `/dashboard/account/fiscal`

**Files:**
- Create: `src/sections/account/order-ticket-config-card.tsx`
- Modify: `src/sections/account/account-fiscal-form.tsx:1-50`, `src/sections/account/account-fiscal-form.tsx:665-682`

**Interfaces:**
- Consumes: `Enterprise`, `updateEnterpriseSettings`, `resolveOrderTicketConfig`, `getDefaultProfileConfig`, `reorderMiddleSections`, `countActiveSectionFields`, `OrderTicketRenderer`, `SAMPLE_TICKET_ORDERS`.
- Produces:
  - `export function OrderTicketConfigCard(props: { enterprise: Enterprise | null; enterpriseId?: string; canEdit: boolean; onSaved?: (config: OrderTicketConfig) => void }): JSX.Element`

- [ ] **Step 1: Implement `src/sections/account/order-ticket-config-card.tsx`**

Build a collapsible Minimals `<Card>` (`CardHeader` + `Collapse` + `Divider`) with a 2-column responsive layout (`md: '1fr 340px'`):
- **Left column (Editor):**
  - Global controls row: Paper width (`80mm` / `58mm`), Default print mode (`Ambas` / `Pedido e Entregador` / `Cozinha`), switches for `Negrito térmico` and `Destaque invertido (tarja preta)`.
  - Profile selector tabs: `Via Pedido / Entregador` (`delivery`) | `Via Cozinha` (`kitchen`) + `Restaurar padrão` button.
  - Ordered list of sections (`profileConfig.sectionOrder`):
    - Each item is a bordered collapsible row showing: expand chevron, section title + subtitle (`"Sempre no começo"` / `"Sempre no fim"` or `"X de Y campos"`), ↑/↓ `IconButton`s (for middle sections), and section `Switch`.
    - Expanded body renders `FormControlLabel` + `Switch` for each field of that section (plus text fields for `customMessage` and `whatsappPromoText` in `footer`, and `Select` for `qrMode` in `qr`).
  - Save button (`LoadingButton`) calling `updateEnterpriseSettings(enterpriseId, { orderTicketConfig: config })` with `toast.success` / `toast.error`.
- **Right column (Live Preview):**
  - Tabs: `Entrega` | `Retirada` | `Mesa`.
  - Scrollable thermal paper container rendering `<OrderTicketRenderer order={SAMPLE_TICKET_ORDERS[previewTab]} enterprise={enterprise} config={config} profile={activeProfile} />`.
  - Button `Imprimir teste` using a dedicated scoped print area `#order-ticket-preview-print-area` so the user can test on their thermal printer right from `/dashboard/account/fiscal`.

- [ ] **Step 2: Mount `<OrderTicketConfigCard />` in `src/sections/account/account-fiscal-form.tsx`**

Store the loaded `Enterprise` object in `AccountFiscalForm` state (`enterpriseDoc`) when `getEnterprise(enterpriseId)` runs, and render `<OrderTicketConfigCard enterprise={enterpriseDoc} enterpriseId={enterpriseId} canEdit={canEdit} />` right below the `<Form>` (outside the main fiscal form submit so saving the Notinha has its own independent save action and never accidentally triggers fiscal/certificate submission).

- [ ] **Step 3: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/account/order-ticket-config-card.tsx src/sections/account/account-fiscal-form.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/account/order-ticket-config-card.tsx src/sections/account/account-fiscal-form.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 4: Commit**

```bash
git add src/sections/account/order-ticket-config-card.tsx src/sections/account/account-fiscal-form.tsx
git commit -m "feat(account-fiscal): add configurable Notinha card with live 80mm/58mm preview"
```

---

### Task 5: Direct NFC-e Issuance Action in `ReceiptDialog`

**Files:**
- Modify: `src/sections/pos/receipt-dialog.tsx:38-60`, `src/sections/pos/receipt-dialog.tsx:240-310`

**Interfaces:**
- Produces updated `ReceiptDialog` props:
  - `onIssueNfce?: () => Promise<void>`
  - `issuingNfce?: boolean`

- [ ] **Step 1: Add `onIssueNfce` and `issuingNfce` props to `ReceiptDialog`**

In `src/sections/pos/receipt-dialog.tsx`:
- Add `onIssueNfce?: () => Promise<void>;` and `issuingNfce?: boolean;` to `Props`.
- In the top action bar (next to Imprimir / PDF / E-mail), when `onIssueNfce && sale.status === 'completed' && sale.nfceStatus !== 'authorized' && sale.nfceStatus !== 'cancelled'`, render a `<LoadingButton size="small" variant="soft" color="warning" loading={issuingNfce} startIcon={<Iconify icon="solar:document-add-bold" />} onClick={onIssueNfce}>Emitir NFC-e</LoadingButton>`.

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/pos/receipt-dialog.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/receipt-dialog.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/pos/receipt-dialog.tsx
git commit -m "feat(pos): allow issuing NFC-e directly from ReceiptDialog header"
```

---

### Task 6: Two Buttons (`Imprimir Pedido` & `Nota Fiscal`) in `/dashboard/pos/online-orders` + i18n

**Files:**
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx:85-115`, `460-488`
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-column.tsx:55-90`, `235-250`
- Modify: `src/sections/pos/online-order-kanban/online-order-kanban-board.tsx:60-95`, `285-300`
- Modify: `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx:55-90`, `565-605`
- Modify: `src/sections/pos/online-order-table-row.tsx:30-60`, `205-245`
- Modify: `src/sections/pos/view/online-order-list-view.tsx:70-90`, `470-545`, `910-935`, `1080-1165`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

**Interfaces:**
- Consumes: `OrderTicketPrintDialog` (Task 3), `ReceiptDialog` with `onIssueNfce` (Task 5), `issueSaleNfceCf` (`src/api/firestore/nfce`), `simulateSefazAuthorization` (`src/sections/fiscal/sefaz-simulator-client`), `getSale` / `updateSaleNfceStatus` (`src/api/firestore/sales`).

- [ ] **Step 1: Add i18n keys to `pt`, `en`, `es` `common.json`**

Add `orderTicket.*` keys (card title/subtitle, global labels, profile tabs, section names, field toggles, preview tabs, print dialog mode labels) and `onlineOrders.actions.printOrder` ("Imprimir Pedido") / `onlineOrders.actions.fiscalNote` ("Nota Fiscal") / `onlineOrders.actions.fiscalNoteDisabledHint` ("Aceite o pedido para emitir/imprimir a Nota Fiscal") to all 3 locale files.

- [ ] **Step 2: Update Kanban Card, Column, Board, Details Drawer, and Table Row**

- Replace single `onPrintReceipt` prop with two explicit callbacks:
  - `onPrintOrder: (order: OnlineOrder) => void` (Notinha — always enabled)
  - `onOpenFiscalNote: (order: OnlineOrder) => void` (Nota Fiscal — enabled when `Boolean(order.saleId)`, disabled with tooltip when pending)
- Render both buttons side by side in:
  - `online-order-kanban-card.tsx` (2 compact icon buttons with Tooltips: printer icon for **Imprimir Pedido**, document icon for **Nota Fiscal**)
  - `online-order-details-drawer.tsx` (2 clear soft/outlined buttons: **Imprimir Pedido** always visible; **Nota Fiscal** enabled when `order.saleId`)
  - `online-order-table-row.tsx` (2 compact icon buttons with Tooltips alongside existing Accept/Reject or View Sale buttons)

- [ ] **Step 3: Wire `online-order-list-view.tsx`**

- Add state `ticketOrder: OnlineOrder | null` and `ticketAutoPrint: boolean` for `OrderTicketPrintDialog`.
- Add `issuingNfce: boolean` and `handleIssueNfceFromReceipt` handler (reusing the same simulator / `issueSaleNfceCf` flow as `sale-details-view.tsx`, then reloading `getSale` into `receiptSale`).
- Update `handleAccept`: when `autoPrintOnAccept` is enabled, find the accepted order and open `OrderTicketPrintDialog` with `ticketAutoPrint = true` (instead of opening `ReceiptDialog`).
- Pass `onPrintOrder={(order) => { setTicketOrder(order); setTicketAutoPrint(false); }}` and `onOpenFiscalNote={handleOpenFiscalNote}` to `OnlineOrderKanbanBoard`, `OnlineOrderDetailsDrawer`, and `OnlineOrderTableRow`.
- Render `<OrderTicketPrintDialog>` alongside `<ReceiptDialog onIssueNfce={handleIssueNfceFromReceipt} issuingNfce={issuingNfce} />`.

- [ ] **Step 4: Run full verification gate**

Run:
```bash
yarn test src/sections/pos/order-ticket/order-ticket-config.test.ts src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts
./node_modules/.bin/eslint --fix src/sections/pos/online-order-kanban/online-order-kanban-card.tsx src/sections/pos/online-order-kanban/online-order-kanban-column.tsx src/sections/pos/online-order-kanban/online-order-kanban-board.tsx src/sections/pos/online-order-kanban/online-order-details-drawer.tsx src/sections/pos/online-order-table-row.tsx src/sections/pos/view/online-order-list-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/pos/online-order-kanban/online-order-kanban-card.tsx src/sections/pos/online-order-kanban/online-order-kanban-column.tsx src/sections/pos/online-order-kanban/online-order-kanban-board.tsx src/sections/pos/online-order-kanban/online-order-details-drawer.tsx src/sections/pos/online-order-table-row.tsx src/sections/pos/view/online-order-list-view.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: All tests PASS, 0 ESLint warnings/errors, 0 TypeScript errors.

- [ ] **Step 5: Commit**

```bash
git add src/sections/pos/online-order-kanban/online-order-kanban-card.tsx src/sections/pos/online-order-kanban/online-order-kanban-column.tsx src/sections/pos/online-order-kanban/online-order-kanban-board.tsx src/sections/pos/online-order-kanban/online-order-details-drawer.tsx src/sections/pos/online-order-table-row.tsx src/sections/pos/view/online-order-list-view.tsx src/locales/langs/pt/common.json src/locales/langs/en/common.json src/locales/langs/es/common.json
git commit -m "feat(online-orders): add separate Print Order (Notinha) and Fiscal Note (NFC-e) buttons"
```
