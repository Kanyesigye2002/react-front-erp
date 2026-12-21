import dayjs from 'dayjs';

import { KPI_THRESHOLDS } from 'src/sections/cash/kpi-thresholds';

// ----------------------------------------------------------------------

export type FefoStatus = 'expired' | 'warning' | 'ok' | 'unknown';

export function classifyExpiry(
  expiresAt: string | null | undefined,
  now: Date,
  warningDays: number = KPI_THRESHOLDS.fefoWarningDays
): FefoStatus {
  if (!expiresAt) {
    return 'unknown';
  }

  const today = dayjs(now).startOf('day');
  const expiry = dayjs(expiresAt).startOf('day');

  if (!expiry.isValid()) {
    return 'unknown';
  }

  if (expiry.isBefore(today, 'day')) {
    return 'expired';
  }

  const daysUntilExpiry = expiry.diff(today, 'day');

  if (daysUntilExpiry <= warningDays) {
    return 'warning';
  }

  return 'ok';
}