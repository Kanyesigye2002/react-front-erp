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
          sectionOrder: [
            'header',
            'items',
            'customer',
            'fulfillment',
            'totals',
            'payment',
            'footer',
            'qr',
          ],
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

    expect(reorderMiddleSections(initial, 'customer', 'up')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'payment', 'down')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'header', 'down')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'footer', 'up')).toEqual(initial);
    expect(reorderMiddleSections(initial, 'qr', 'up')).toEqual(initial);
  });

  it('counts active fields per section accurately', () => {
    const delivery = getDefaultProfileConfig('delivery').sections;
    const kitchen = getDefaultProfileConfig('kitchen').sections;

    expect(countActiveSectionFields('customer', delivery)).toEqual({ active: 2, total: 2 });
    expect(countActiveSectionFields('customer', kitchen)).toEqual({ active: 1, total: 2 });
    expect(countActiveSectionFields('items', kitchen)).toEqual({ active: 4, total: 5 });
  });
});
