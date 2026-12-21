# Public Store UX (Cache de Catálogo, Imagens Blur Sincronizadas e BottomSheet Garçom) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminar skeleton/refetch repetido ao navegar em `/p/:slug/*`, padronizar todas as imagens da loja pública com o componente `Image` (`effect="blur"`) + pré-carregamento sincronizado em background, e transformar o botão Garçom em um BottomSheet ("Chamar garçom" / "Fechar conta" condicional) com estado ativo persistente até o garçom encerrar o chamado no ERP.

**Architecture:** Um `PublicStorefrontProvider` montado em `src/routes/sections/public-store.tsx` armazena o catálogo por `slug` em memória (com deduplicação de requests concorrentes) e aciona `preloadPublicStoreImages` uma única vez por `slug`. Todas as imagens de `/p/:slug/*` passam a usar `Image` (`src/components/image`). Para mesas, `loadPublicTableStatus` em `functions/online-orders.js` expõe `pendingAlert` no `tableInfo`, alimentando o novo `PublicWaiterActionSheet` e o estado ativo do botão Garçom tanto no banner da vitrine quanto no `PublicTableTrackerDrawer`.

**Tech Stack:** React 18, TypeScript, MUI 5 (`Drawer`, `Alert`, `Button`, `Stack`), `src/components/image` (`react-lazy-load-image-component`), React Router v6, Firebase Cloud Functions v2, Vitest, ESLint (`perfectionist/sort-imports`, `--max-warnings=0`).

## Global Constraints

- Sempre executar antes de concluir alterações em `.ts`/`.tsx`: `./node_modules/.bin/eslint --fix <arquivos>`, `./node_modules/.bin/eslint --max-warnings=0 <arquivos>`, `./node_modules/.bin/tsc --noEmit`.
- Imports ordenados por categoria e por tamanho de linha crescente (`perfectionist/sort-imports`, `perfectionist/sort-named-imports`) com `import type` obrigatório para tipos.
- Idioma padrão `pt` com chaves novas em `src/locales/langs/{pt,en,es}/common.json`.
- Testes via `npx vitest run <arquivo>`.
- Spec de referência: `docs/superpowers/specs/2026-12-21-public-store-ux-cache-images-waiter-sheet-design.md`.

---

### Task 1: Pré-carregador Sincronizado de Imagens (`public-store-image-preloader.ts`)

**Files:**
- Create: `src/sections/public-store/public-store-image-preloader.ts`
- Test: `src/sections/public-store/__tests__/public-store-image-preloader.test.ts`

**Interfaces:**
- Consumes: `PublicStorefront` de `src/api/firestore/online-orders`
- Produces:
  - `extractPublicStoreImageUrls(store: PublicStorefront): string[]`
  - `preloadPublicStoreImages(store: PublicStorefront, options?: { concurrency?: number }): void`
  - `resetPreloadedPublicStoreImagesForTest(): void`

- [ ] **Step 1: Write the failing test**

Create `src/sections/public-store/__tests__/public-store-image-preloader.test.ts`:

```ts
import type { PublicStorefront } from 'src/api/firestore/online-orders';

import { it, expect, describe } from 'vitest';

import { extractPublicStoreImageUrls } from '../public-store-image-preloader';

function makeStore(partial: Partial<PublicStorefront> = {}): PublicStorefront {
  return {
    enterpriseId: 'ent-1',
    slug: 'super-acai',
    storeName: 'Super Açaí',
    acceptDelivery: true,
    acceptPickup: true,
    deliveryFee: 5,
    minOrderValue: 10,
    estimatedMinutes: 30,
    acceptOnlinePix: true,
    paymentMethodsOnDelivery: ['pix', 'cash'],
    products: [],
    ...partial,
  };
}

describe('extractPublicStoreImageUrls', () => {
  it('extrai e deduplica URLs na ordem de prioridade (banner, logo, produtos, complementos)', () => {
    const store = makeStore({
      bannerUrl: 'https://cdn.test/banner.jpg',
      logoUrl: 'https://cdn.test/logo.png',
      products: [
        {
          id: 'p1',
          name: 'Açaí 500ml',
          salePrice: 20,
          imageUrl: 'https://cdn.test/p1.jpg',
          complementGroups: [
            {
              id: 'g1',
              name: 'Frutas',
              required: false,
              min: 0,
              max: 2,
              options: [
                { id: 'o1', name: 'Morango', price: 3, active: true, imageUrl: 'https://cdn.test/o1.jpg' },
                { id: 'o2', name: 'Duplicada', price: 0, active: true, imageUrl: 'https://cdn.test/p1.jpg' },
                { id: 'o3', name: 'Sem foto', price: 0, active: true },
              ],
            },
          ],
        },
        {
          id: 'p2',
          name: 'Açaí 300ml',
          salePrice: 15,
          imageUrl: '   ',
        },
      ],
    });

    expect(extractPublicStoreImageUrls(store)).toEqual([
      'https://cdn.test/banner.jpg',
      'https://cdn.test/logo.png',
      'https://cdn.test/p1.jpg',
      'https://cdn.test/o1.jpg',
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sections/public-store/__tests__/public-store-image-preloader.test.ts`
Expected: FAIL — cannot resolve `../public-store-image-preloader`

- [ ] **Step 3: Implement `src/sections/public-store/public-store-image-preloader.ts`**

```ts
import type { PublicStorefront } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

const preloadedUrls = new Set<string>();

function addValidUrl(target: string[], seen: Set<string>, raw?: string | null) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url || seen.has(url)) return;
  seen.add(url);
  target.push(url);
}

export function extractPublicStoreImageUrls(store: PublicStorefront): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  addValidUrl(urls, seen, store.bannerUrl);
  addValidUrl(urls, seen, store.logoUrl);

  (store.products ?? []).forEach((product) => {
    addValidUrl(urls, seen, product.imageUrl);
  });

  (store.products ?? []).forEach((product) => {
    (product.complementGroups ?? []).forEach((group) => {
      (group.options ?? []).forEach((option) => {
        addValidUrl(urls, seen, option.imageUrl);
      });
    });
  });

  return urls;
}

export function preloadPublicStoreImages(
  store: PublicStorefront,
  options: { concurrency?: number } = {}
): void {
  if (typeof window === 'undefined' || typeof window.Image === 'undefined') return;

  const queue = extractPublicStoreImageUrls(store).filter((url) => !preloadedUrls.has(url));
  if (queue.length === 0) return;

  queue.forEach((url) => preloadedUrls.add(url));

  const maxConcurrency = Math.max(1, options.concurrency ?? 6);
  let cursor = 0;

  const runNext = () => {
    if (cursor >= queue.length) return;
    const url = queue[cursor];
    cursor += 1;

    const img = new window.Image();
    img.decoding = 'async';
    img.onload = runNext;
    img.onerror = runNext;
    img.src = url;
  };

  const workers = Math.min(maxConcurrency, queue.length);
  for (let i = 0; i < workers; i += 1) {
    runNext();
  }
}

export function resetPreloadedPublicStoreImagesForTest(): void {
  preloadedUrls.clear();
}
```

- [ ] **Step 4: Run test, lint, and commit**

Run:
- `npx vitest run src/sections/public-store/__tests__/public-store-image-preloader.test.ts` (Expected: PASS)
- `./node_modules/.bin/eslint --fix src/sections/public-store/public-store-image-preloader.ts src/sections/public-store/__tests__/public-store-image-preloader.test.ts`
- `./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-store-image-preloader.ts src/sections/public-store/__tests__/public-store-image-preloader.test.ts`

```bash
git add src/sections/public-store/public-store-image-preloader.ts src/sections/public-store/__tests__/public-store-image-preloader.test.ts
git commit -m "feat(public-store): add background image preloader for catalog URLs"
```

---

### Task 2: Cache Compartilhado de Catálogo (`PublicStorefrontProvider` + Integração nas Views)

**Files:**
- Create: `src/sections/public-store/public-storefront-cache.ts`
- Create: `src/sections/public-store/public-storefront-context.tsx`
- Modify: `src/routes/sections/public-store.tsx`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx`
- Modify: `src/sections/public-store/view/public-checkout-view.tsx`
- Modify: `src/sections/public-store/view/public-orders-view.tsx`
- Test: `src/sections/public-store/__tests__/public-storefront-cache.test.ts`

**Interfaces:**
- Consumes: `getPublicStorefrontCf`, `PublicStorefront` (`src/api/firestore/online-orders`), `preloadPublicStoreImages` (Task 1)
- Produces:
  - `createStorefrontCacheStore(fetcher)` em `public-storefront-cache.ts`
  - `PublicStorefrontProvider`, `usePublicStorefront(slug: string)` em `public-storefront-context.tsx`

- [ ] **Step 1: Write the failing test**

Create `src/sections/public-store/__tests__/public-storefront-cache.test.ts`:

```ts
import type { PublicStorefront } from 'src/api/firestore/online-orders';

import { vi, it, expect, describe } from 'vitest';

import { createStorefrontCacheStore } from '../public-storefront-cache';

function makeStore(slug: string): PublicStorefront {
  return {
    enterpriseId: 'ent-1',
    slug,
    storeName: `Loja ${slug}`,
    acceptDelivery: true,
    acceptPickup: true,
    deliveryFee: 0,
    minOrderValue: 0,
    estimatedMinutes: 25,
    acceptOnlinePix: false,
    paymentMethodsOnDelivery: ['cash'],
    products: [],
  };
}

describe('createStorefrontCacheStore', () => {
  it('busca apenas uma vez por slug e reaproveita o cache em chamadas subsequentes', async () => {
    const fetcher = vi.fn(async (slug: string) => makeStore(slug));
    const cache = createStorefrontCacheStore(fetcher);

    const first = await cache.ensure('super-acai');
    const second = await cache.ensure('super-acai');

    expect(first.slug).toBe('super-acai');
    expect(second).toBe(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(cache.get('super-acai')).toBe(first);
  });

  it('deduplica chamadas concorrentes para o mesmo slug', async () => {
    let resolveFn: ((value: PublicStorefront) => void) | null = null;
    const fetcher = vi.fn(
      () =>
        new Promise<PublicStorefront>((resolve) => {
          resolveFn = resolve;
        })
    );
    const cache = createStorefrontCacheStore(fetcher);

    const p1 = cache.ensure('super-acai');
    const p2 = cache.ensure('super-acai');

    expect(fetcher).toHaveBeenCalledTimes(1);
    resolveFn?.(makeStore('super-acai'));

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);
  });

  it('permite hidratar manualmente sem disparar novo fetch', async () => {
    const fetcher = vi.fn(async (slug: string) => makeStore(slug));
    const cache = createStorefrontCacheStore(fetcher);
    const hydrated = makeStore('super-acai');

    cache.hydrate('super-acai', hydrated);
    const res = await cache.ensure('super-acai');

    expect(res).toBe(hydrated);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sections/public-store/__tests__/public-storefront-cache.test.ts`
Expected: FAIL — cannot resolve `../public-storefront-cache`

- [ ] **Step 3: Implement `src/sections/public-store/public-storefront-cache.ts`**

```ts
import type { PublicStorefront } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

export type StorefrontFetcher = (slug: string) => Promise<PublicStorefront>;

export function createStorefrontCacheStore(fetcher: StorefrontFetcher) {
  const bySlug = new Map<string, PublicStorefront>();
  const inFlight = new Map<string, Promise<PublicStorefront>>();

  const get = (slug: string): PublicStorefront | null => bySlug.get(slug) ?? null;

  const hydrate = (slug: string, data: PublicStorefront): void => {
    if (!slug) return;
    bySlug.set(slug, data);
  };

  const fetchFresh = (slug: string): Promise<PublicStorefront> => {
    const running = inFlight.get(slug);
    if (running) return running;

    const promise = fetcher(slug)
      .then((data) => {
        bySlug.set(slug, data);
        return data;
      })
      .finally(() => {
        inFlight.delete(slug);
      });

    inFlight.set(slug, promise);
    return promise;
  };

  const ensure = (slug: string): Promise<PublicStorefront> => {
    const cached = bySlug.get(slug);
    if (cached) return Promise.resolve(cached);
    return fetchFresh(slug);
  };

  return {
    get,
    hydrate,
    ensure,
    refresh: fetchFresh,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/sections/public-store/__tests__/public-storefront-cache.test.ts`
Expected: PASS (3 tests)

- [ ] **Step 5: Implement `src/sections/public-store/public-storefront-context.tsx`**

```tsx
import type { ReactNode } from 'react';
import type { PublicStorefront } from 'src/api/firestore/online-orders';

import { useRef, useMemo, useState, useEffect, useContext, useCallback, createContext } from 'react';

import { getPublicStorefrontCf } from 'src/api/firestore/online-orders';

import { createStorefrontCacheStore } from './public-storefront-cache';
import { preloadPublicStoreImages } from './public-store-image-preloader';

// ----------------------------------------------------------------------

type PublicStorefrontContextValue = {
  getCached: (slug: string) => PublicStorefront | null;
  hydrateStore: (slug: string, data: PublicStorefront) => void;
  ensureStore: (slug: string) => Promise<PublicStorefront>;
  refreshStore: (slug: string) => Promise<PublicStorefront>;
  version: number;
};

const PublicStorefrontContext = createContext<PublicStorefrontContextValue | null>(null);

export function PublicStorefrontProvider({ children }: { children: ReactNode }) {
  const cacheRef = useRef<ReturnType<typeof createStorefrontCacheStore> | null>(null);
  if (!cacheRef.current) {
    cacheRef.current = createStorefrontCacheStore(getPublicStorefrontCf);
  }

  const [version, setVersion] = useState(0);

  const getCached = useCallback((slug: string) => cacheRef.current!.get(slug), []);

  const hydrateStore = useCallback((slug: string, data: PublicStorefront) => {
    if (!slug) return;
    const existing = cacheRef.current!.get(slug);
    if (!existing) {
      cacheRef.current!.hydrate(slug, data);
      preloadPublicStoreImages(data);
      setVersion((v) => v + 1);
    }
  }, []);

  const ensureStore = useCallback(async (slug: string) => {
    const existing = cacheRef.current!.get(slug);
    if (existing) return existing;

    const data = await cacheRef.current!.ensure(slug);
    preloadPublicStoreImages(data);
    setVersion((v) => v + 1);
    return data;
  }, []);

  const refreshStore = useCallback(async (slug: string) => {
    const data = await cacheRef.current!.refresh(slug);
    preloadPublicStoreImages(data);
    setVersion((v) => v + 1);
    return data;
  }, []);

  const value = useMemo(
    () => ({
      getCached,
      hydrateStore,
      ensureStore,
      refreshStore,
      version,
    }),
    [getCached, hydrateStore, ensureStore, refreshStore, version]
  );

  return (
    <PublicStorefrontContext.Provider value={value}>{children}</PublicStorefrontContext.Provider>
  );
}

export function usePublicStorefront(
  slug: string,
  options: { initialStore?: PublicStorefront | null; autoFetch?: boolean } = {}
) {
  const ctx = useContext(PublicStorefrontContext);
  if (!ctx) {
    throw new Error('usePublicStorefront must be used within PublicStorefrontProvider');
  }

  const { initialStore = null, autoFetch = true } = options;
  const cached = slug ? ctx.getCached(slug) : null;
  const store = cached ?? initialStore;

  const [loading, setLoading] = useState<boolean>(() => Boolean(autoFetch && slug && !store));
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (slug && initialStore && !ctx.getCached(slug)) {
      ctx.hydrateStore(slug, initialStore);
    }
  }, [ctx, initialStore, slug]);

  useEffect(() => {
    if (!autoFetch || !slug) {
      setLoading(false);
      return undefined;
    }

    if (ctx.getCached(slug)) {
      setLoading(false);
      setError(null);
      return undefined;
    }

    let active = true;
    setLoading(true);
    setError(null);

    ctx
      .ensureStore(slug)
      .then(() => {
        if (!active) return;
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [autoFetch, ctx, slug]);

  const refreshStorefront = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!slug) return null;
      if (!silent && !ctx.getCached(slug)) {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await ctx.refreshStore(slug);
        return data;
      } catch (err) {
        setError(err);
        return null;
      } finally {
        setLoading(false);
      }
    },
    [ctx, slug]
  );

  return {
    store,
    loading: loading && !store,
    error,
    refreshStorefront,
    ensureStorefront: () => (slug ? ctx.ensureStore(slug) : Promise.resolve(null)),
  };
}
```

- [ ] **Step 6: Mount `PublicStorefrontProvider` in `src/routes/sections/public-store.tsx`**

Wrap `PublicCartProvider` inside `PublicStorefrontProvider`:

```tsx
import { PublicCartProvider } from 'src/sections/public-store/public-cart-context';
import { PublicStorefrontProvider } from 'src/sections/public-store/public-storefront-context';
```

```tsx
    element: (
      <PublicStorefrontProvider>
        <PublicCartProvider>
          <Suspense fallback={<SplashScreen />}>
            <Outlet />
          </Suspense>
        </PublicCartProvider>
      </PublicStorefrontProvider>
    ),
```

- [ ] **Step 7: Wire `usePublicStorefront` in `PublicStorefrontView`, `PublicCheckoutView`, and `PublicOrdersView`**

1. In `src/sections/public-store/view/public-storefront-view.tsx`:
   - Remove local `const [store, setStore] = useState<PublicStorefront | null>(null);` and `const [loading, setLoading] = useState(true);` and `loadStorefront` `useEffect`.
   - Use:
     ```tsx
     const { store, loading, error: storeError } = usePublicStorefront(slug);

     useEffect(() => {
       if (storeError) {
         toast.error(getFirebaseErrorMessage(storeError, t('publicStore.loadError')));
       }
     }, [storeError, t]);
     ```
2. In `src/sections/public-store/view/public-checkout-view.tsx`:
   - Replace local `store`/`loading`/`loadStorefront` with:
     ```tsx
     const {
       store,
       loading,
       error: storeError,
     } = usePublicStorefront(slug, { initialStore: stateStore });
     ```
   - Add a `useEffect` that initializes `paymentChannel`, `paymentMethod`, and `deliveryType` once when `store` becomes available (using a `storeDefaultsAppliedRef` so user selections aren't overwritten) and shows `toast.error` if `storeError` is set.
3. In `src/sections/public-store/view/public-orders-view.tsx`:
   - Use `const { store: cachedStore, ensureStorefront } = usePublicStorefront(slug, { autoFetch: false });`
   - In `handleReorder`: replace `const store = await getPublicStorefrontCf(slug);` with `const store = cachedStore ?? (await ensureStorefront()); if (!store) return;`.

- [ ] **Step 8: Run tests, ESLint, TypeScript check, and commit**

Run:
- `npx vitest run src/sections/public-store/__tests__/public-storefront-cache.test.ts`
- `./node_modules/.bin/eslint --fix src/sections/public-store/public-storefront-cache.ts src/sections/public-store/public-storefront-context.tsx src/routes/sections/public-store.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/view/public-checkout-view.tsx src/sections/public-store/view/public-orders-view.tsx src/sections/public-store/__tests__/public-storefront-cache.test.ts`
- `./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-storefront-cache.ts src/sections/public-store/public-storefront-context.tsx src/routes/sections/public-store.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/view/public-checkout-view.tsx src/sections/public-store/view/public-orders-view.tsx src/sections/public-store/__tests__/public-storefront-cache.test.ts`
- `./node_modules/.bin/tsc --noEmit`

```bash
git add src/sections/public-store/public-storefront-cache.ts src/sections/public-store/public-storefront-context.tsx src/routes/sections/public-store.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/view/public-checkout-view.tsx src/sections/public-store/view/public-orders-view.tsx src/sections/public-store/__tests__/public-storefront-cache.test.ts
git commit -m "feat(public-store): share storefront cache across /p/:slug/* routes to avoid repeated skeletons"
```

---

### Task 3: Padronização de Imagens com `Image` (`effect="blur"`) nos 7 Pontos de `/p/:slug/*`

**Files:**
- Modify: `src/sections/public-store/view/public-storefront-view.tsx`
- Modify: `src/sections/public-store/product-complements-selector.tsx`
- Modify: `src/sections/public-store/checkout/checkout-step-bag.tsx`

**Interfaces:**
- Consumes: `Image` de `src/components/image`
- Produces: Todos os elementos de imagem da loja pública usando `Image` com `effect="blur"` e dimensões preservadas (zero `<Box component="img" />` restante em `src/sections/public-store/`).

- [ ] **Step 1: Atualizar os 4 pontos de `component="img"` + `Avatar` em `public-storefront-view.tsx`**

Importar `import { Image } from 'src/components/image';` e substituir:
1. Banner `contain` (~linha 916):
   ```tsx
   <Image
     src={store.bannerUrl}
     alt={store.storeName}
     effect="blur"
     sx={{
       width: 1,
       display: 'block',
       '& img': { objectFit: 'contain', height: 'auto' },
     }}
   />
   ```
2. Banner `cover` (~linha 941):
   ```tsx
   <Image
     src={store.bannerUrl}
     alt={store.storeName}
     effect="blur"
     sx={{
       inset: 0,
       position: 'absolute',
       width: 1,
       height: 1,
     }}
   />
   ```
3. Card de produto (~linha 1456):
   ```tsx
   <Image
     src={product.imageUrl}
     alt={product.name}
     effect="blur"
     sx={{
       width: 1,
       height: 1,
       '& img': {
         transition: 'transform 0.2s',
         '&:hover': { transform: 'scale(1.04)' },
       },
     }}
   />
   ```
4. Modal de detalhes do produto (~linha 1936):
   ```tsx
   <Image
     src={selectedProduct.imageUrl}
     alt={selectedProduct.name}
     effect="blur"
     sx={{ width: 1, height: 1 }}
   />
   ```
5. Logo `Avatar` (~linha 903): adicionar `imgProps={{ decoding: 'async' }}`.

- [ ] **Step 2: Atualizar miniaturas em `product-complements-selector.tsx` (~linha 211)**

Importar `import { Image } from 'src/components/image';` e substituir `<Box component="img" ... />` por:
```tsx
<Image
  src={option.imageUrl}
  alt={option.name}
  effect="blur"
  sx={{
    width: 56,
    height: 56,
    borderRadius: 1.25,
    flexShrink: 0,
    bgcolor: 'background.neutral',
    border: (theme) =>
      `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.14)}`,
  }}
/>
```

- [ ] **Step 3: Atualizar os 2 pontos em `checkout-step-bag.tsx` (~linhas 94 e 327)**

Importar `import { Image } from 'src/components/image';` e substituir ambos `<Box component="img" ... />` por:
```tsx
<Image
  src={line.imageUrl}
  alt={line.name}
  effect="blur"
  sx={{ width: 1, height: 1 }}
/>
```
e na sugestão/upsell:
```tsx
<Image
  src={product.imageUrl}
  alt={product.name}
  effect="blur"
  sx={{ width: 1, height: 1 }}
/>
```

- [ ] **Step 4: Verificar que não restou `component="img"` em `src/sections/public-store/`, rodar ESLint + tsc e commitar**

Run:
- `./node_modules/.bin/eslint --fix src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/product-complements-selector.tsx src/sections/public-store/checkout/checkout-step-bag.tsx`
- `./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/product-complements-selector.tsx src/sections/public-store/checkout/checkout-step-bag.tsx`
- `./node_modules/.bin/tsc --noEmit`

```bash
git add src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/product-complements-selector.tsx src/sections/public-store/checkout/checkout-step-bag.tsx
git commit -m "feat(public-store): standardize storefront and checkout images with blur Image component"
```

---

### Task 4: Expor `pendingAlert` no `loadPublicTableStatus` (Backend + Tipo TS)

**Files:**
- Modify: `functions/online-orders.js:1591-1605`
- Modify: `src/api/firestore/online-orders.ts:513-536`

**Interfaces:**
- Produces:
  - `PublicTablePendingAlert` em `src/api/firestore/online-orders.ts`
  - `PublicTableSessionStatus['table']['pendingAlert']?: PublicTablePendingAlert | null`
  - `tableInfo.pendingAlert` retornado pela Cloud Function `getPublicOrderStatus` (quando `tableCode` é enviado), independente de `callerDigits.length < 10`.

- [ ] **Step 1: Atualizar `loadPublicTableStatus` em `functions/online-orders.js`**

Dentro de `loadPublicTableStatus` (logo após `const store = enterprise?.onlineStore || {};`):

```js
  const rawPendingAlert =
    tableData.pendingAlert &&
    typeof tableData.pendingAlert === 'object' &&
    tableData.pendingAlert.id
      ? {
          id: String(tableData.pendingAlert.id),
          type: String(tableData.pendingAlert.type || 'waiter_call'),
          createdAt: String(tableData.pendingAlert.createdAt || ''),
        }
      : null;

  const tableInfo = {
    id: matchedTableDoc.id,
    number: String(tableData.number || ''),
    label: tableData.label ? String(tableData.label) : undefined,
    area: tableData.area ? String(tableData.area) : undefined,
    qrCodeSlug: String(tableData.qrCodeSlug || rawTableCode),
    status: String(tableData.status || 'available'),
    acceptingOrders: tableData.acceptingOrders !== false,
    acceptTableOrders: store.acceptTableOrders !== false,
    pendingAlert: rawPendingAlert,
  };
```

- [ ] **Step 2: Atualizar o tipo em `src/api/firestore/online-orders.ts`**

Adicionar `PublicTablePendingAlert` e o campo opcional `pendingAlert` em `PublicTableSessionStatus['table']`:

```ts
export type PublicTablePendingAlert = {
  id: string;
  type: TableAttentionType;
  createdAt: string;
};

export type PublicTableSessionStatus = {
  table: {
    id: string;
    number: string;
    label?: string;
    area?: string;
    qrCodeSlug: string;
    status: string;
    acceptingOrders?: boolean;
    acceptTableOrders?: boolean;
    pendingAlert?: PublicTablePendingAlert | null;
  };
```

- [ ] **Step 3: Validar sintaxe JS da function, ESLint + tsc no frontend e commitar**

Run:
- `node --check functions/online-orders.js` (Expected: exit 0)
- `./node_modules/.bin/eslint --fix src/api/firestore/online-orders.ts`
- `./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/online-orders.ts`
- `./node_modules/.bin/tsc --noEmit`

```bash
git add functions/online-orders.js src/api/firestore/online-orders.ts
git commit -m "feat(tables): expose pendingAlert in loadPublicTableStatus for active waiter state"
```

---

### Task 5: `PublicWaiterActionSheet` (BottomSheet), Estado Ativo do Botão Garçom, i18n e Integração Final

**Files:**
- Create: `src/sections/public-store/public-waiter-action-sheet.tsx`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx`
- Modify: `src/sections/public-store/public-table-tracker-drawer.tsx`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`
- Test: `src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts`

**Interfaces:**
- Consumes: `PublicTablePendingAlert`, `TableAttentionResult` (`src/api/firestore/online-orders`), `PUBLIC_STORE_MAX_WIDTH` (`public-store-helpers.ts`)
- Produces:
  - `getWaiterButtonState(activeAlert: PublicTablePendingAlert | null)`
  - `getWaiterSheetState(activeAlert: PublicTablePendingAlert | null, hasOrders: boolean)`
  - `PublicWaiterActionSheet`

- [ ] **Step 1: Write the failing test**

Create `src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts`:

```ts
import { it, expect, describe } from 'vitest';

import {
  getWaiterSheetState,
  getWaiterButtonState,
} from '../public-waiter-action-sheet';

describe('public-waiter-action-sheet helpers', () => {
  it('retorna botão inativo quando não há alerta pendente', () => {
    const state = getWaiterButtonState(null);
    expect(state.isActive).toBe(false);
    expect(state.kind).toBe('idle');
  });

  it('retorna botão ativo para waiter_call e bloqueia reenvio duplicado no sheet', () => {
    const alert = {
      id: 'a1',
      type: 'waiter_call' as const,
      createdAt: '2026-12-21T12:30:00.000Z',
    };
    const btn = getWaiterButtonState(alert);
    expect(btn.isActive).toBe(true);
    expect(btn.kind).toBe('waiter_call');

    const sheetNoOrders = getWaiterSheetState(alert, false);
    expect(sheetNoOrders.canCallWaiter).toBe(false);
    expect(sheetNoOrders.showCloseBill).toBe(false);

    const sheetWithOrders = getWaiterSheetState(alert, true);
    expect(sheetWithOrders.canCallWaiter).toBe(false);
    expect(sheetWithOrders.showCloseBill).toBe(true);
  });

  it('exibe botão ativo para fechamento de conta e mostra Fechar conta somente se houver pedido', () => {
    const alert = {
      id: 'a2',
      type: 'bill_payment_table' as const,
      createdAt: '2026-12-21T12:40:00.000Z',
    };
    const btn = getWaiterButtonState(alert);
    expect(btn.isActive).toBe(true);
    expect(btn.kind).toBe('bill_requested');

    expect(getWaiterSheetState(null, false).showCloseBill).toBe(false);
    expect(getWaiterSheetState(null, true).showCloseBill).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts`
Expected: FAIL — cannot resolve `../public-waiter-action-sheet`

- [ ] **Step 3: Implement `src/sections/public-store/public-waiter-action-sheet.tsx`**

Implementar `getWaiterButtonState`, `getWaiterSheetState` e o componente `PublicWaiterActionSheet` (`Drawer anchor="bottom"`, handle superior, `Alert` de status ativo quando `activeAlert` existe, card/botão "Chamar garçom" desabilitado se `activeAlert?.type === 'waiter_call'`, card/botão "Fechar conta" exibido somente se `hasOrders === true`, usando chaves de tradução `publicStore.waiterSheet.*`).

- [ ] **Step 4: Adicionar chaves i18n em `pt`, `en` e `es`**

Em `src/locales/langs/{pt,en,es}/common.json` dentro de `publicStore`, adicionar `waiterSheet`:
- `buttonIdle` ("Garçom" / "Waiter" / "Mesero")
- `buttonWaiterActive` ("Garçom chamado" / "Waiter called" / "Mesero llamado")
- `buttonBillActive` ("Conta solicitada" / "Bill requested" / "Cuenta solicitada")
- `title` ("Atendimento da Mesa {{number}}" / ...)
- `subtitle` ("Como podemos ajudar sua mesa agora?" / ...)
- `activeWaiterNotice` ("O garçom já foi chamado e está a caminho da sua mesa. O botão ficará ativo até o atendimento ser concluído." / ...)
- `activeBillNotice` ("Sua solicitação de fechamento de conta já está em aberto com a equipe." / ...)
- `callWaiterTitle` ("Chamar garçom" / ...)
- `callWaiterDesc` ("Solicitar atendimento presencial na mesa" / ...)
- `callWaiterActiveBadge` ("Chamado ativo" / ...)
- `closeBillTitle` ("Fechar conta" / ...)
- `closeBillDesc` ("Ver resumo dos pedidos, dividir ou pagar a conta" / ...)

- [ ] **Step 5: Integrar `PublicWaiterActionSheet` e estado ativo em `PublicStorefrontView` e `PublicTableTrackerDrawer`**

1. Em `PublicStorefrontView`:
   - Adicionar estado `waiterSheetOpen` e helper `applyOptimisticTableAlert(alert: TableAttentionResult)` que atualiza `tableStatus.table.pendingAlert` imediatamente.
   - Trocar o botão `Garçom` do banner da mesa para abrir `setWaiterSheetOpen(true)` e exibir estado ativo (cor `warning`, `variant="contained"`, dot pulsante, label de `getWaiterButtonState(activeAlert)`).
   - Renderizar `<PublicWaiterActionSheet />` passando:
     - `activeAlert={tableStatus?.table?.pendingAlert ?? null}`
     - `hasOrders={(tableStatus?.orders?.length ?? 0) > 0}`
     - `onCallWaiter`: chama `requestTableAttentionCf({ attentionType: 'waiter_call', ... })`, aplica `applyOptimisticTableAlert(res)`, exibe `toast.success` e fecha o sheet.
     - `onRequestCloseBill`: fecha o sheet, chama `loadTableStatus(false)` e abre `setTableTrackerOpen(true)`.
   - Passar `onAlertCreated={applyOptimisticTableAlert}` e `onOpenWaiterSheet={() => setWaiterSheetOpen(true)}` para `<PublicTableTrackerDrawer />`.
2. Em `PublicTableTrackerDrawer`:
   - Aceitar props opcionais `onAlertCreated?: (alert: TableAttentionResult) => void` e `onOpenWaiterSheet?: () => void`.
   - No cabeçalho, usar `getWaiterButtonState(tableStatus?.table?.pendingAlert ?? null)` para manter o botão Garçom sincronizado e abrir o `PublicWaiterActionSheet` ao clicar.
   - Em `handleConfirmPaymentStep`, após `requestTableAttentionCf` retornar `alert`, invocar `onAlertCreated?.(alert)` para ativar o botão Garçom imediatamente com o estado de conta solicitada.

- [ ] **Step 6: Run full test suite, ESLint zero-warnings, TypeScript check, and commit**

Run:
- `npx vitest run src/sections/public-store/__tests__/` (Expected: ALL PASS)
- `./node_modules/.bin/eslint --fix src/sections/public-store/public-waiter-action-sheet.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/public-table-tracker-drawer.tsx src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts`
- `./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-waiter-action-sheet.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/public-table-tracker-drawer.tsx src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts`
- `./node_modules/.bin/tsc --noEmit`

```bash
git add src/sections/public-store/public-waiter-action-sheet.tsx src/sections/public-store/view/public-storefront-view.tsx src/sections/public-store/public-table-tracker-drawer.tsx src/locales/langs/pt/common.json src/locales/langs/en/common.json src/locales/langs/es/common.json src/sections/public-store/__tests__/public-waiter-action-sheet.test.ts
git commit -m "feat(public-store): add waiter bottomsheet with conditional close-bill and persistent active state"
```
