import { it, expect, describe } from 'vitest';

import { KPI_THRESHOLDS } from './kpi-thresholds';
import {
  wasteRatio,
  cashMismatch,
  breakEvenPoint,
  laborCostPercent,
  projectLiquidity,
  sumPayrollPayables,
} from './managerial-kpis';

describe('KPI_THRESHOLDS', () => {
  it('matches spec defaults', () => {
    expect(KPI_THRESHOLDS.wasteAlertRatio).toBe(0.15);
    expect(KPI_THRESHOLDS.cmvDriftAlertAbs).toBe(0.05);
    expect(KPI_THRESHOLDS.fefoWarningDays).toBe(7);
  });
});

describe('cashMismatch', () => {
  it('is accrual minus cash', () => {
    expect(cashMismatch(1000, 800)).toBe(200);
  });
});

describe('breakEvenPoint', () => {
  it('returns null when contribution margin <= 0', () => {
    expect(breakEvenPoint({ fixedOperatingCost: 100, netRevenue: 100, cogs: 80, paymentFees: 30 })).toBeNull();
  });
  it('computes fixed / contribution ratio', () => {
    // net 1000, cogs 400, fees 100 → contrib 500 → margin 0.5 → BE = 200/0.5 = 400
    expect(breakEvenPoint({ fixedOperatingCost: 200, netRevenue: 1000, cogs: 400, paymentFees: 100 })).toBe(400);
  });
});

describe('laborCostPercent', () => {
  it('returns null when netRevenue is 0', () => {
    expect(laborCostPercent(100, 0)).toBeNull();
  });
  it('returns percent 0-100 scale', () => {
    expect(laborCostPercent(200, 1000)).toBe(20);
  });
});

describe('wasteRatio', () => {
  it('returns null when raw is 0', () => {
    expect(wasteRatio(0, 10)).toBeNull();
  });
  it('is 1 - output/raw', () => {
    expect(wasteRatio(100, 80)).toBeCloseTo(0.2);
  });
});

describe('projectLiquidity', () => {
  it('adds AR and subtracts AP due within window', () => {
    const result = projectLiquidity({
      closingBalance: 1000,
      asOf: '2026-12-03',
      windowDays: 7,
      openReceivables: [{ dueDate: '2026-12-05', amount: 200 }],
      openPayables: [{ dueDate: '2026-12-06', amount: 50 }],
    });
    expect(result).toBe(1150);
  });
  it('ignores items outside window', () => {
    const result = projectLiquidity({
      closingBalance: 1000,
      asOf: '2026-12-03',
      windowDays: 7,
      openReceivables: [{ dueDate: '2026-12-20', amount: 999 }],
      openPayables: [],
    });
    expect(result).toBe(1000);
  });
  it('includes overdue items before asOf', () => {
    const result = projectLiquidity({
      closingBalance: 1000,
      asOf: '2026-12-03',
      windowDays: 7,
      openReceivables: [{ dueDate: '2026-11-20', amount: 100 }],
      openPayables: [{ dueDate: '2026-12-01', amount: 40 }],
    });
    expect(result).toBe(1060);
  });
});

describe('sumPayrollPayables', () => {
  const alwaysInBounds = () => true;

  it('sums operating payroll by default', () => {
    const total = sumPayrollPayables(
      [
        { category: 'payroll', amount: 500, status: 'open', startDate: '2026-12-01' },
        { category: 'rent', amount: 200, status: 'open', startDate: '2026-12-01' },
      ],
      {},
      alwaysInBounds
    );
    expect(total).toBe(500);
  });

  it('excludes payroll with dreClass ignore', () => {
    const total = sumPayrollPayables(
      [
        {
          category: 'payroll',
          amount: 500,
          status: 'open',
          startDate: '2026-12-01',
          dreClass: 'ignore',
        },
        {
          category: 'payroll',
          amount: 300,
          status: 'open',
          startDate: '2026-12-01',
          dreClass: 'operating',
        },
      ],
      {},
      alwaysInBounds
    );
    expect(total).toBe(300);
  });
});