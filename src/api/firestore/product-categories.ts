import { doc, addDoc, getDocs, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';

import { FIRESTORE } from 'src/lib/firebase';

import { enterpriseCollection } from './paths';
import { omitUndefined } from './omit-undefined';

// ----------------------------------------------------------------------

export type ProductCategoryModel = 'standard' | 'pizza';

export type ProductCategoryDeliveryStatus = 'active' | 'out_of_stock' | 'inactive';

export type ProductCategory = {
  id: string;
  name: string;
  model: ProductCategoryModel;
  deliveryStatus: ProductCategoryDeliveryStatus;
  active: boolean;
  requireAdvanceScheduling: boolean;
  allowPromotion: boolean;
  restrictHours: boolean;
  availableDays?: number[];
  availableFrom?: string;
  availableTo?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

function categoryRef(enterpriseId: string, id: string) {
  return doc(enterpriseCollection(enterpriseId, 'productCategories'), id);
}

function parseDeliveryStatus(data: Record<string, unknown>): ProductCategoryDeliveryStatus {
  if (
    data.deliveryStatus === 'active' ||
    data.deliveryStatus === 'out_of_stock' ||
    data.deliveryStatus === 'inactive'
  ) {
    return data.deliveryStatus;
  }
  return data.active === false ? 'inactive' : 'active';
}

function parseAvailableDays(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const days = raw
    .map((value) => Number(value))
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6);
  return Array.from(new Set(days)).sort((a, b) => a - b);
}

function mapCategory(id: string, data: Record<string, unknown>): ProductCategory {
  const deliveryStatus = parseDeliveryStatus(data);

  return {
    id,
    name: String(data.name ?? ''),
    model: data.model === 'pizza' ? 'pizza' : 'standard',
    deliveryStatus,
    active: deliveryStatus === 'active',
    requireAdvanceScheduling: data.requireAdvanceScheduling === true,
    allowPromotion: data.allowPromotion !== false,
    restrictHours: data.restrictHours === true,
    availableDays: parseAvailableDays(data.availableDays),
    availableFrom:
      typeof data.availableFrom === 'string' && data.availableFrom.trim()
        ? data.availableFrom.trim()
        : undefined,
    availableTo:
      typeof data.availableTo === 'string' && data.availableTo.trim()
        ? data.availableTo.trim()
        : undefined,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAt: String(data.createdAt ?? ''),
    updatedAt: String(data.updatedAt ?? ''),
  };
}

function sortCategories(rows: ProductCategory[]): ProductCategory[] {
  return [...rows].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR')
  );
}

export async function listProductCategories(enterpriseId: string): Promise<ProductCategory[]> {
  const snap = await getDocs(enterpriseCollection(enterpriseId, 'productCategories'));
  const rows = snap.docs.map((d) => mapCategory(d.id, d.data() as Record<string, unknown>));
  return sortCategories(rows);
}

export type CreateProductCategoryInput = {
  name: string;
  model?: ProductCategoryModel;
  deliveryStatus?: ProductCategoryDeliveryStatus;
  active?: boolean;
  requireAdvanceScheduling?: boolean;
  allowPromotion?: boolean;
  restrictHours?: boolean;
  availableDays?: number[];
  availableFrom?: string;
  availableTo?: string;
  sortOrder?: number;
};

export async function createProductCategory(
  enterpriseId: string,
  input: CreateProductCategoryInput
): Promise<ProductCategory> {
  const now = new Date().toISOString();
  const deliveryStatus: ProductCategoryDeliveryStatus =
    input.deliveryStatus ?? (input.active === false ? 'inactive' : 'active');
  const active = deliveryStatus === 'active';

  const payload = omitUndefined({
    name: input.name.trim(),
    model: input.model ?? 'standard',
    deliveryStatus,
    active,
    requireAdvanceScheduling: input.requireAdvanceScheduling ?? false,
    allowPromotion: input.allowPromotion ?? true,
    restrictHours: input.restrictHours ?? false,
    availableDays: input.availableDays,
    availableFrom: input.availableFrom?.trim() || undefined,
    availableTo: input.availableTo?.trim() || undefined,
    sortOrder: input.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
  });

  const ref = await addDoc(enterpriseCollection(enterpriseId, 'productCategories'), payload);
  return mapCategory(ref.id, payload as Record<string, unknown>);
}

export type UpdateProductCategoryInput = Partial<{
  name: string;
  model: ProductCategoryModel;
  deliveryStatus: ProductCategoryDeliveryStatus;
  active: boolean;
  requireAdvanceScheduling: boolean;
  allowPromotion: boolean;
  restrictHours: boolean;
  availableDays: number[];
  availableFrom: string;
  availableTo: string;
  sortOrder: number;
}>;

export async function updateProductCategory(
  enterpriseId: string,
  id: string,
  input: UpdateProductCategoryInput
): Promise<void> {
  const { deliveryStatus: inputDeliveryStatus, active: inputActive } = input;
  let deliveryStatus: ProductCategoryDeliveryStatus | undefined;
  let active: boolean | undefined;

  if (inputDeliveryStatus !== undefined) {
    deliveryStatus = inputDeliveryStatus;
    active = deliveryStatus === 'active';
  } else if (inputActive !== undefined) {
    active = inputActive;
    deliveryStatus = inputActive ? 'active' : 'inactive';
  }

  const payload = omitUndefined({
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    model: input.model,
    deliveryStatus,
    active,
    requireAdvanceScheduling: input.requireAdvanceScheduling,
    allowPromotion: input.allowPromotion,
    restrictHours: input.restrictHours,
    availableDays: input.availableDays,
    availableFrom: input.availableFrom !== undefined ? input.availableFrom.trim() : undefined,
    availableTo: input.availableTo !== undefined ? input.availableTo.trim() : undefined,
    sortOrder: input.sortOrder,
    updatedAt: new Date().toISOString(),
  });

  await updateDoc(categoryRef(enterpriseId, id), payload);
}

export async function deleteProductCategory(enterpriseId: string, id: string): Promise<void> {
  await deleteDoc(categoryRef(enterpriseId, id));
}

export async function reorderProductCategories(
  enterpriseId: string,
  orderedIds: string[]
): Promise<void> {
  if (orderedIds.length === 0) return;
  const now = new Date().toISOString();
  const batch = writeBatch(FIRESTORE);
  orderedIds.forEach((id, index) => {
    batch.update(categoryRef(enterpriseId, id), {
      sortOrder: index,
      updatedAt: now,
    });
  });
  await batch.commit();
}

const inFlightEnsureByEnterprise = new Map<string, Promise<ProductCategory[]>>();

export function ensureExistingProductCategories(
  enterpriseId: string,
  candidateNames: string[]
): Promise<ProductCategory[]> {
  const existingPromise = inFlightEnsureByEnterprise.get(enterpriseId);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const existing = await listProductCategories(enterpriseId);
    const existingNames = new Set(existing.map((cat) => cat.name.trim().toLowerCase()));
    const nextOrder = existing.reduce((max, cat) => Math.max(max, cat.sortOrder), -1) + 1;

    const missingNames: string[] = [];
    candidateNames.forEach((rawName) => {
      const trimmed = rawName.trim();
      if (!trimmed) return;
      const normalized = trimmed.toLowerCase();
      if (existingNames.has(normalized)) return;
      existingNames.add(normalized);
      missingNames.push(trimmed);
    });

    if (missingNames.length === 0) {
      return existing;
    }

    const createdList = await Promise.all(
      missingNames.map((name, index) =>
        createProductCategory(enterpriseId, {
          name,
          model: 'standard',
          deliveryStatus: 'active',
          allowPromotion: true,
          requireAdvanceScheduling: false,
          restrictHours: false,
          sortOrder: nextOrder + index,
        })
      )
    );

    return sortCategories([...existing, ...createdList]);
  })().finally(() => {
    inFlightEnsureByEnterprise.delete(enterpriseId);
  });

  inFlightEnsureByEnterprise.set(enterpriseId, run);
  return run;
}
