import { it, expect, describe } from 'vitest';

import {
  buildCartLineKey,
  validateGroupSelection,
  getEffectiveOptionPrice,
  formatComplementRuleSummary,
  formatComplementsSummaryText,
  normalizeComplementGroupRules,
} from '../complement-rules';

import type { ComplementOption, SelectedProductComplement } from '../complement-rules';

describe('complement-rules', () => {
  describe('getEffectiveOptionPrice', () => {
    it('returns option price when pricingMode is per_option', () => {
      expect(
        getEffectiveOptionPrice({ pricingMode: 'per_option', uniformPrice: 10 }, { price: 4.5 })
      ).toBe(4.5);
    });

    it('returns uniformPrice when pricingMode is same_price', () => {
      expect(
        getEffectiveOptionPrice({ pricingMode: 'same_price', uniformPrice: 7.9 }, { price: 2.5 })
      ).toBe(7.9);
    });

    it('clamps negative prices to 0', () => {
      expect(
        getEffectiveOptionPrice({ pricingMode: 'per_option', uniformPrice: 5 }, { price: -3 })
      ).toBe(0);
      expect(
        getEffectiveOptionPrice({ pricingMode: 'same_price', uniformPrice: -2 }, { price: 4 })
      ).toBe(0);
    });
  });

  describe('normalizeComplementGroupRules', () => {
    it('forces max=1, allowRepeat=false, min=1 when required and !allowMultiple', () => {
      expect(
        normalizeComplementGroupRules({
          required: true,
          allowMultiple: false,
          minSelections: 3,
          maxSelections: 5,
          allowRepeat: true,
        })
      ).toEqual({
        required: true,
        allowMultiple: false,
        minSelections: 1,
        maxSelections: 1,
        allowRepeat: false,
      });
    });

    it('forces max=1, allowRepeat=false, min=0 when optional and !allowMultiple', () => {
      expect(
        normalizeComplementGroupRules({
          required: false,
          allowMultiple: false,
          minSelections: 2,
          maxSelections: 4,
          allowRepeat: true,
        })
      ).toEqual({
        required: false,
        allowMultiple: false,
        minSelections: 0,
        maxSelections: 1,
        allowRepeat: false,
      });
    });

    it('clamps min and max when allowMultiple is true', () => {
      expect(
        normalizeComplementGroupRules({
          required: true,
          allowMultiple: true,
          minSelections: 0,
          maxSelections: 5,
          allowRepeat: true,
        })
      ).toEqual({
        required: true,
        allowMultiple: true,
        minSelections: 1,
        maxSelections: 5,
        allowRepeat: true,
      });

      expect(
        normalizeComplementGroupRules({
          required: true,
          allowMultiple: true,
          minSelections: 8,
          maxSelections: 3,
          allowRepeat: false,
        })
      ).toEqual({
        required: true,
        allowMultiple: true,
        minSelections: 3,
        maxSelections: 3,
        allowRepeat: false,
      });

      expect(
        normalizeComplementGroupRules({
          required: false,
          allowMultiple: true,
          minSelections: -1,
          maxSelections: 0,
          allowRepeat: false,
        })
      ).toEqual({
        required: false,
        allowMultiple: true,
        minSelections: 0,
        maxSelections: 1,
        allowRepeat: false,
      });
    });
  });

  describe('formatComplementRuleSummary', () => {
    it('formats required multiple with min=5, max=5, allowRepeat=true', () => {
      expect(
        formatComplementRuleSummary({
          required: true,
          allowMultiple: true,
          minSelections: 5,
          maxSelections: 5,
          allowRepeat: true,
        })
      ).toBe('Obrigatório: escolha de 5 a 5 unidades, podendo repetir');
    });

    it('formats optional multiple with min=0, max=10, allowRepeat=true', () => {
      expect(
        formatComplementRuleSummary({
          required: false,
          allowMultiple: true,
          minSelections: 0,
          maxSelections: 10,
          allowRepeat: true,
        })
      ).toBe('Opcional: escolha até 10 unidades, podendo repetir');
    });

    it('formats required single choice', () => {
      expect(
        formatComplementRuleSummary({
          required: true,
          allowMultiple: false,
          minSelections: 1,
          maxSelections: 1,
          allowRepeat: false,
        })
      ).toBe('Obrigatório: escolha 1 opção');
    });

    it('formats optional single choice', () => {
      expect(
        formatComplementRuleSummary({
          required: false,
          allowMultiple: false,
          minSelections: 0,
          maxSelections: 1,
          allowRepeat: false,
        })
      ).toBe('Opcional: escolha até 1 opção');
    });

    it('formats multiple without repeat', () => {
      expect(
        formatComplementRuleSummary({
          required: false,
          allowMultiple: true,
          minSelections: 0,
          maxSelections: 3,
          allowRepeat: false,
        })
      ).toBe('Opcional: escolha até 3 opções');
    });
  });

  describe('validateGroupSelection', () => {
    const options: ComplementOption[] = [
      { id: 'opt-1', name: 'Morango', price: 2, active: true },
      { id: 'opt-2', name: 'Ovomaltine', price: 3, active: true },
      { id: 'opt-3', name: 'Inativo', price: 1, active: false },
    ];

    it('counts only active options and reports missingCount when below min', () => {
      const result = validateGroupSelection(
        {
          required: true,
          allowMultiple: true,
          minSelections: 3,
          maxSelections: 5,
          allowRepeat: true,
          options,
        },
        { 'opt-1': 1, 'opt-3': 5 }
      );

      expect(result.valid).toBe(false);
      expect(result.totalSelected).toBe(1);
      expect(result.missingCount).toBe(2);
      expect(result.error).toBeDefined();
    });

    it('rejects repeated option when allowRepeat is false', () => {
      const result = validateGroupSelection(
        {
          required: false,
          allowMultiple: true,
          minSelections: 0,
          maxSelections: 3,
          allowRepeat: false,
          options,
        },
        { 'opt-1': 2 }
      );

      expect(result.valid).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('rejects when totalSelected exceeds maxSelections', () => {
      const result = validateGroupSelection(
        {
          required: true,
          allowMultiple: true,
          minSelections: 1,
          maxSelections: 2,
          allowRepeat: true,
          options,
        },
        { 'opt-1': 2, 'opt-2': 1 }
      );

      expect(result.valid).toBe(false);
      expect(result.totalSelected).toBe(3);
      expect(result.missingCount).toBe(0);
      expect(result.error).toBeDefined();
    });

    it('validates when within min..max and rules satisfied', () => {
      const result = validateGroupSelection(
        {
          required: true,
          allowMultiple: true,
          minSelections: 2,
          maxSelections: 5,
          allowRepeat: true,
          options,
        },
        { 'opt-1': 2, 'opt-2': 1 }
      );

      expect(result).toEqual({
        valid: true,
        totalSelected: 3,
        missingCount: 0,
      });
    });
  });

  describe('buildCartLineKey', () => {
    const compA: SelectedProductComplement = {
      groupId: 'g1',
      groupName: 'Adicionais',
      optionId: 'o1',
      optionName: 'Morango',
      qty: 1,
      unitPrice: 2,
    };
    const compB: SelectedProductComplement = {
      groupId: 'g1',
      groupName: 'Adicionais',
      optionId: 'o2',
      optionName: 'Ovomaltine',
      qty: 2,
      unitPrice: 3,
    };

    it('is deterministic regardless of complement array order', () => {
      expect(buildCartLineKey('prod-1', [compA, compB], 'sem granola')).toBe(
        buildCartLineKey('prod-1', [compB, compA], '  sem granola  ')
      );
    });

    it('differentiates by qty, complements, and notes', () => {
      const base = buildCartLineKey('prod-1', [compA]);
      const diffQty = buildCartLineKey('prod-1', [{ ...compA, qty: 2 }]);
      const diffNotes = buildCartLineKey('prod-1', [compA], 'capricha');
      const noComp = buildCartLineKey('prod-1');

      expect(base).not.toBe(diffQty);
      expect(base).not.toBe(diffNotes);
      expect(base).not.toBe(noComp);
    });
  });

  describe('formatComplementsSummaryText', () => {
    it('returns empty string when no complements', () => {
      expect(formatComplementsSummaryText(undefined)).toBe('');
      expect(formatComplementsSummaryText([])).toBe('');
    });

    it('formats selected complements with qty and name', () => {
      const text = formatComplementsSummaryText([
        {
          groupId: 'g1',
          groupName: 'Adicionais',
          optionId: 'o1',
          optionName: 'Ovomaltine',
          qty: 2,
          unitPrice: 2.99,
        },
        {
          groupId: 'g1',
          groupName: 'Adicionais',
          optionId: 'o2',
          optionName: 'Leite em pó',
          qty: 1,
          unitPrice: 0,
        },
      ]);

      expect(text).toContain('2x Ovomaltine');
      expect(text).toContain('1x Leite em pó');
    });
  });
});
