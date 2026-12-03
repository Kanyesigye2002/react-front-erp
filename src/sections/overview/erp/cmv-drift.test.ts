import { it, expect, describe } from 'vitest';

import { KPI_THRESHOLDS } from 'src/sections/cash/kpi-thresholds';

import { computeCmvDrift } from './cmv-drift';

describe('computeCmvDrift', () => {
  it('skips missing products', () => {
    const r = computeCmvDrift({
      lines: [
        { productId: 'a', qty: 2 },
        { productId: 'missing', qty: 5 },
      ],
      realTotalCost: 20,
      costByProductId: { a: 10 },
    });
    expect(r.theoretical).toBe(20);
    expect(r.real).toBe(20);
    expect(r.varPct).toBe(0);
  });
  it('alerts when abs drift > threshold', () => {
    const r = computeCmvDrift({
      lines: [{ productId: 'a', qty: 1 }],
      realTotalCost: 12,
      costByProductId: { a: 10 },
    });
    expect(r.varPct).toBeCloseTo(0.2);
    expect(r.alert).toBe(true);
    expect(Math.abs(r.varPct!) > KPI_THRESHOLDS.cmvDriftAlertAbs).toBe(true);
  });
  it('null varPct when theoretical is 0', () => {
    const r = computeCmvDrift({ lines: [], realTotalCost: 0, costByProductId: {} });
    expect(r.varPct).toBeNull();
    expect(r.alert).toBe(false);
  });
});