import { doc, addDoc, getDocs, updateDoc, deleteDoc } from 'firebase/firestore';

import { enterpriseCollection } from './paths';
import { omitUndefined } from './omit-undefined';

// ----------------------------------------------------------------------

export type ProductCategory = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

function categoryRef(enterpriseId: string, id: string) {
  return doc(enterpriseCollection(enterpriseId, 'productCategories'), id);
}

function mapCategory(id: string, data: Record<string, unknown>): ProductCategory {
  return {
    id,
    name: String(data.name ?? ''),
    active: data.active !== false,
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : 0,
    createdAt: String(data.createdAt ?? ''),
    updatedAt: String(data.updatedAt ?? ''),
  };
}

export async function listProductCategories(enterpriseId: string): Promise<ProductCategory[]> {
  const snap = await getDocs(enterpriseCollection(enterpriseId, 'productCategories'));
  const rows = snap.docs.map((d) => mapCategory(d.id, d.data() as Record<string, unknown>));
  rows.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR'));
  return rows;
}

export type CreateProductCategoryInput = {
  name: string;
  active?: boolean;
  sortOrder?: number;
};

export async function createProductCategory(
  enterpriseId: string,
  input: CreateProductCategoryInput
): Promise<ProductCategory> {
  const now = new Date().toISOString();
  const payload = omitUndefined({
    name: input.name.trim(),
    active: input.active ?? true,
    sortOrder: input.sortOrder ?? 0,
    createdAt: now,
    updatedAt: now,
  });

  const ref = await addDoc(enterpriseCollection(enterpriseId, 'productCategories'), payload);
  return mapCategory(ref.id, payload as Record<string, unknown>);
}

export type UpdateProductCategoryInput = Partial<{
  name: string;
  active: boolean;
  sortOrder: number;
}>;

export async function updateProductCategory(
  enterpriseId: string,
  id: string,
  input: UpdateProductCategoryInput
): Promise<void> {
  const payload = omitUndefined({
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    active: input.active,
    sortOrder: input.sortOrder,
    updatedAt: new Date().toISOString(),
  });

  await updateDoc(categoryRef(enterpriseId, id), payload);
}

export async function deleteProductCategory(enterpriseId: string, id: string): Promise<void> {
  await deleteDoc(categoryRef(enterpriseId, id));
}
