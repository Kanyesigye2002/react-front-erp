import { KPI_THRESHOLDS } from 'src/sections/cash/kpi-thresholds';

// ----------------------------------------------------------------------

export type CmvDriftLine = { productId: string; qty: number };

export function computeCmvDrift(input: {
  lines: CmvDriftLine[];
  realTotalCost: number;
  costByProductId: Record<string, number>;
}): { theoretical: number; real: number; varPct: number | null; alert: boolean } {
  const theoretical = input.lines.reduce((sum, line) => {
    const unitCost = input.costByProductId[line.productId];
    if (unitCost === undefined) {
      return sum;
    }
    return sum + line.qty * unitCost;
  }, 0);

  const real = input.realTotalCost;

  let varPct: number | null = null;
  if (theoretical !== 0) {
    varPct = (real - theoretical) / theoretical;
  }

  const alert =
    varPct !== null && Math.abs(varPct) > KPI_THRESHOLDS.cmvDriftAlertAbs;

  return { theoretical, real, varPct, alert };
}