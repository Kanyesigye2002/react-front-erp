export type ComplementPricingMode = 'per_option' | 'same_price';

export type ComplementOption = {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number;
  active: boolean;
};

export type ComplementGroupRules = {
  required: boolean;
  allowMultiple: boolean;
  minSelections: number;
  maxSelections: number;
  allowRepeat: boolean;
};

export type ComplementGroup = ComplementGroupRules & {
  id: string;
  name: string;
  active: boolean;
  pricingMode: ComplementPricingMode;
  uniformPrice: number;
  options: ComplementOption[];
  productIds: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type SelectedProductComplement = {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  qty: number;
  unitPrice: number;
};

// ----------------------------------------------------------------------

export function getEffectiveOptionPrice(
  group: Pick<ComplementGroup, 'pricingMode' | 'uniformPrice'>,
  option: Pick<ComplementOption, 'price'>
): number {
  const raw = group.pricingMode === 'same_price' ? group.uniformPrice : option.price;
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, raw);
}

export function normalizeComplementGroupRules(rules: ComplementGroupRules): ComplementGroupRules {
  const required = Boolean(rules.required);
  const allowMultiple = Boolean(rules.allowMultiple);

  if (!allowMultiple) {
    return {
      required,
      allowMultiple: false,
      minSelections: required ? 1 : 0,
      maxSelections: 1,
      allowRepeat: false,
    };
  }

  const maxSelections = Math.max(1, Math.floor(Number(rules.maxSelections) || 1));
  const rawMin = Math.floor(Number(rules.minSelections) || 0);
  const clampedMin = Math.min(rawMin, maxSelections);
  const minSelections = required ? Math.max(1, clampedMin) : Math.max(0, clampedMin);

  return {
    required,
    allowMultiple: true,
    minSelections,
    maxSelections,
    allowRepeat: Boolean(rules.allowRepeat),
  };
}

export function formatComplementRuleSummary(rules: ComplementGroupRules): string {
  const norm = normalizeComplementGroupRules(rules);
  const prefix = norm.required ? 'Obrigatório' : 'Opcional';

  if (!norm.allowMultiple) {
    return norm.required
      ? `${prefix}: escolha 1 opção`
      : `${prefix}: escolha até 1 opção`;
  }

  const unitLabel = norm.allowRepeat ? 'unidades' : 'opções';
  const repeatSuffix = norm.allowRepeat ? ', podendo repetir' : '';

  if (norm.minSelections > 0) {
    return `${prefix}: escolha de ${norm.minSelections} a ${norm.maxSelections} ${unitLabel}${repeatSuffix}`;
  }

  return `${prefix}: escolha até ${norm.maxSelections} ${unitLabel}${repeatSuffix}`;
}

export function validateGroupSelection(
  group: Pick<
    ComplementGroup,
    'required' | 'allowMultiple' | 'minSelections' | 'maxSelections' | 'allowRepeat' | 'options'
  >,
  countsByOptionId: Record<string, number>
): { valid: boolean; totalSelected: number; missingCount: number; error?: string } {
  const norm = normalizeComplementGroupRules(group);
  const activeOptionIds = new Set(group.options.filter((o) => o.active).map((o) => o.id));

  let totalSelected = 0;
  let hasInvalidRepeat = false;

  Object.entries(countsByOptionId).forEach(([optionId, rawCount]) => {
    if (!activeOptionIds.has(optionId)) return;
    const count = Math.max(0, Math.floor(Number(rawCount) || 0));
    if (count === 0) return;
    if (!norm.allowRepeat && count > 1) {
      hasInvalidRepeat = true;
    }
    totalSelected += count;
  });

  const missingCount = Math.max(0, norm.minSelections - totalSelected);

  if (hasInvalidRepeat) {
    return {
      valid: false,
      totalSelected,
      missingCount,
      error: 'Não é permitido repetir a mesma opção neste grupo.',
    };
  }

  if (totalSelected < norm.minSelections) {
    return {
      valid: false,
      totalSelected,
      missingCount,
      error: `Escolha pelo menos ${norm.minSelections} ${norm.allowRepeat ? 'unidade(s)' : 'opção(ões)'}.`,
    };
  }

  if (totalSelected > norm.maxSelections) {
    return {
      valid: false,
      totalSelected,
      missingCount: 0,
      error: `Escolha no máximo ${norm.maxSelections} ${norm.allowRepeat ? 'unidade(s)' : 'opção(ões)'}.`,
    };
  }

  return {
    valid: true,
    totalSelected,
    missingCount: 0,
  };
}

export function buildCartLineKey(
  productId: string,
  complements?: SelectedProductComplement[],
  notes?: string
): string {
  const normalizedNotes = (notes ?? '').trim();
  const normalizedComplements = (complements ?? [])
    .filter((c) => c.qty > 0)
    .map((c) => `${c.groupId}:${c.optionId}:${c.qty}`)
    .sort()
    .join('|');

  return `${productId}::${normalizedComplements}::${normalizedNotes}`;
}

export function formatComplementsSummaryText(complements?: SelectedProductComplement[]): string {
  if (!complements || complements.length === 0) return '';

  return complements
    .filter((c) => c.qty > 0)
    .map((c) => `${c.qty}x ${c.optionName}`)
    .join(', ');
}
