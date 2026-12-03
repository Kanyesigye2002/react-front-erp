// ----------------------------------------------------------------------

export const KPI_THRESHOLDS = {
  wasteAlertRatio: 0.15,
  cmvDriftAlertAbs: 0.05,
  fefoWarningDays: 7,
} as const;

export const BREAK_EVEN_FIXED_CATEGORIES = [
  'rent',
  'utilities_power',
  'utilities_internet',
  'subscription',
  'payroll',
] as const;