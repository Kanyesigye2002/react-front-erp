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
