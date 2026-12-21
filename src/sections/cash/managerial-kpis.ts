import type { FinancialCategory } from 'src/api/firestore/payables';

import dayjs from 'dayjs';

import { resolvePayableDreClass } from './accrual-dre';

import type { DreClass } from './accrual-dre';

// ----------------------------------------------------------------------

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function cashMismatch(accrualNetProfit: number, cashLedgerNet: number): number {
  return round2(accrualNetProfit - cashLedgerNet);
}

export function projectLiquidity(input: {
  closingBalance: number;
  openReceivables: { dueDate: string; amount: number }[];
  openPayables: { dueDate: string; amount: number }[];
  asOf: string;
  windowDays: 7 | 15 | 30;
}): number {
  const windowEnd = dayjs(input.asOf).add(input.windowDays, 'day');

  // Include overdue (dueDate < asOf) and items due through end of forward window.
  const isDueByWindowEnd = (dueDate: string) => {
    const due = dayjs(dueDate);
    return due.isBefore(windowEnd, 'day') || due.isSame(windowEnd, 'day');
  };

  const receivablesInWindow = input.openReceivables
    .filter((item) => isDueByWindowEnd(item.dueDate))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const payablesInWindow = input.openPayables
    .filter((item) => isDueByWindowEnd(item.dueDate))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  return round2(input.closingBalance + receivablesInWindow - payablesInWindow);
}

export function breakEvenPoint(input: {
  fixedOperatingCost: number;
  netRevenue: number;
  cogs: number;
  paymentFees: number;
}): number | null {
  const netRevenue = Number(input.netRevenue) || 0;
  const contribution = round2(netRevenue - (Number(input.cogs) || 0) - (Number(input.paymentFees) || 0));

  if (contribution <= 0 || netRevenue <= 0) {
    return null;
  }

  const contributionMarginRatio = contribution / netRevenue;
  return round2((Number(input.fixedOperatingCost) || 0) / contributionMarginRatio);
}

export function laborCostPercent(payrollAmount: number, netRevenue: number): number | null {
  const revenue = Number(netRevenue) || 0;
  if (revenue <= 0) {
    return null;
  }
  return round2(((Number(payrollAmount) || 0) / revenue) * 100);
}

export function wasteRatio(rawQtyUsed: number, outputQty: number): number | null {
  const raw = Number(rawQtyUsed) || 0;
  if (raw <= 0) {
    return null;
  }
  return round2(1 - (Number(outputQty) || 0) / raw);
}

export function sumPayrollPayables(
  payables: {
    category: FinancialCategory | string;
    amount: number;
    status: string;
    active?: boolean;
    competenceDate?: string;
    startDate: string;
    dreClass?: DreClass;
  }[],
  bounds: { start?: unknown; end?: unknown },
  isInBounds: (dateOnly: string, bounds: { start?: unknown; end?: unknown }) => boolean
): number {
  const total = payables.reduce((sum, payable) => {
    if (payable.active === false) return sum;
    if (payable.status === 'cancelled') return sum;
    if (payable.category !== 'payroll') return sum;
    if (
      resolvePayableDreClass({
        category: payable.category as FinancialCategory,
        dreClass: payable.dreClass,
      }) !== 'operating'
    ) {
      return sum;
    }

    const competence = payable.competenceDate || payable.startDate;
    if (!isInBounds(competence, bounds)) return sum;

    return sum + (Number(payable.amount) || 0);
  }, 0);

  return round2(total);
}