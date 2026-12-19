import type {
  ComplementGroup,
  ComplementOption,
  ComplementPricingMode,
} from 'src/sections/inventory/product/complement-rules';

import { doc, addDoc, getDocs, updateDoc, deleteDoc } from 'firebase/firestore';

import { normalizeComplementGroupRules } from 'src/sections/inventory/product/complement-rules';

import { enterpriseCollection } from './paths';
import { omitUndefined } from './omit-undefined';

// ----------------------------------------------------------------------

export type { ComplementGroup, ComplementOption, ComplementPricingMode };

function complementGroupRef(enterpriseId: string, id: string) {
  return doc(enterpriseCollection(enterpriseId, 'complementGroups'), id);
}

function mapOption(raw: unknown): ComplementOption | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const id = String(rec.id ?? '').trim();
  const name = String(rec.name ?? '').trim();
  if (!id || !name) return null;

  return {
    id,
    name,
    description: rec.description ? String(rec.description) : undefined,
    imageUrl: rec.imageUrl ? String(rec.imageUrl) : undefined,
    price: typeof rec.price === 'number' && Number.isFinite(rec.price) ? Math.max(0, rec.price) : 0,
    active: rec.active !== false,
  };
}

function mapComplementGroup(id: string, data: Record<string, unknown>): ComplementGroup {
  const pricingMode: ComplementPricingMode =
    data.pricingMode === 'same_price' ? 'same_price' : 'per_option';

  const normalizedRules = normalizeComplementGroupRules({
    required: data.required === true,
    allowMultiple: data.allowMultiple === true,
    minSelections: typeof data.minSelections === 'number' ? data.minSelections : 0,
    maxSelections: typeof data.maxSelections === 'number' ? data.maxSelections : 1,
    allowRepeat: data.allowRepeat === true,
  });

  const options = Array.isArray(data.options)
    ? data.options.map(mapOption).filter((o): o is ComplementOption => o !== null)
    : [];

  const productIds = Array.isArray(data.productIds)
    ? Array.from(new Set(data.productIds.map((pid) => String(pid)).filter(Boolean)))
    : [];

  return {
    id,
    name: String(data.name ?? ''),
    active: data.active !== false,
    pricingMode,
    uniformPrice:
      typeof data.uniformPrice === 'number' && Number.isFinite(data.uniformPrice)
        ? Math.max(0, data.uniformPrice)
        : 0,
    ...normalizedRules,
    options,
    productIds,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAt: String(data.createdAt ?? ''),
    updatedAt: String(data.updatedAt ?? ''),
  };
}

function sanitizeOptions(options: ComplementOption[]): Record<string, unknown>[] {
  return options.map((opt) =>
    omitUndefined({
      id: opt.id,
      name: opt.name.trim(),
      description: opt.description?.trim() || undefined,
      imageUrl: opt.imageUrl?.trim() || undefined,
      price: Math.max(0, Number(opt.price) || 0),
      active: opt.active !== false,
    })
  );
}

export async function listComplementGroups(enterpriseId: string): Promise<ComplementGroup[]> {
  const snap = await getDocs(enterpriseCollection(enterpriseId, 'complementGroups'));
  const rows = snap.docs.map((d) => mapComplementGroup(d.id, d.data() as Record<string, unknown>));
  rows.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'));
  return rows;
}

export type CreateComplementGroupInput = Omit<ComplementGroup, 'id' | 'createdAt' | 'updatedAt'>;

export async function createComplementGroup(
  enterpriseId: string,
  input: CreateComplementGroupInput
): Promise<ComplementGroup> {
  const now = new Date().toISOString();
  const normalizedRules = normalizeComplementGroupRules(input);

  const payload = omitUndefined({
    name: input.name.trim(),
    active: input.active !== false,
    pricingMode: input.pricingMode,
    uniformPrice: Math.max(0, Number(input.uniformPrice) || 0),
    ...normalizedRules,
    options: sanitizeOptions(input.options),
    productIds: Array.from(new Set(input.productIds.filter(Boolean))),
    sortOrder: typeof input.sortOrder === 'number' ? input.sortOrder : 0,
    createdAt: now,
    updatedAt: now,
  });

  const ref = await addDoc(enterpriseCollection(enterpriseId, 'complementGroups'), payload);
  return mapComplementGroup(ref.id, payload as Record<string, unknown>);
}

export type UpdateComplementGroupInput = Partial<CreateComplementGroupInput>;

export async function updateComplementGroup(
  enterpriseId: string,
  id: string,
  input: UpdateComplementGroupInput
): Promise<void> {
  const hasRuleField =
    input.required !== undefined ||
    input.allowMultiple !== undefined ||
    input.minSelections !== undefined ||
    input.maxSelections !== undefined ||
    input.allowRepeat !== undefined;

  const normalizedRules = hasRuleField
    ? normalizeComplementGroupRules({
        required: input.required ?? false,
        allowMultiple: input.allowMultiple ?? false,
        minSelections: input.minSelections ?? 0,
        maxSelections: input.maxSelections ?? 1,
        allowRepeat: input.allowRepeat ?? false,
      })
    : {};

  const payload = omitUndefined({
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    active: input.active,
    pricingMode: input.pricingMode,
    ...(input.uniformPrice !== undefined
      ? { uniformPrice: Math.max(0, Number(input.uniformPrice) || 0) }
      : {}),
    ...normalizedRules,
    ...(input.options !== undefined ? { options: sanitizeOptions(input.options) } : {}),
    ...(input.productIds !== undefined
      ? { productIds: Array.from(new Set(input.productIds.filter(Boolean))) }
      : {}),
    sortOrder: input.sortOrder,
    updatedAt: new Date().toISOString(),
  });

  await updateDoc(complementGroupRef(enterpriseId, id), payload);
}

export async function deleteComplementGroup(enterpriseId: string, id: string): Promise<void> {
  await deleteDoc(complementGroupRef(enterpriseId, id));
}

export async function syncProductComplementLinks(
  enterpriseId: string,
  productId: string,
  selectedGroupIds: string[]
): Promise<void> {
  const groups = await listComplementGroups(enterpriseId);
  const selectedSet = new Set(selectedGroupIds);
  const now = new Date().toISOString();

  const updates: Promise<void>[] = [];

  groups.forEach((group) => {
    const currentlyLinked = group.productIds.includes(productId);
    const shouldBeLinked = selectedSet.has(group.id);

    if (currentlyLinked === shouldBeLinked) return;

    const nextProductIds = shouldBeLinked
      ? [...group.productIds, productId]
      : group.productIds.filter((pid) => pid !== productId);

    updates.push(
      updateDoc(complementGroupRef(enterpriseId, group.id), {
        productIds: nextProductIds,
        updatedAt: now,
      })
    );
  });

  await Promise.all(updates);
}
