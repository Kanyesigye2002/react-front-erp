# Vitrine Pública: Busca Animada Mobile, Banner PC 1:1, Regra Master de Loja Online e Pratos Super Açaí — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Melhorar a usabilidade mobile da busca em `/p/:slug` com animação Framer Motion, corrigir a paridade 1:1 de altura e Foco Vertical do banner no PC entre `/dashboard/account/online-store` e `/p/:slug`, aplicar a regra master "Loja online ativa" ignorando horários e caixa aberto (catálogo e mesa), e cadastrar os 12 novos pratos da Super Açaí (`ent-super-acai`) com fotos no Firebase Storage.

**Architecture:** Quatro fatias independentes e testáveis: (1) regra master no domínio compartilhado + Cloud Functions `online-orders.js`; (2) `bannerDesktopHeight` + helper `getBannerDesktopAspectRatio` unificando preview desktop e vitrine real; (3) componente isolado `PublicStoreSearchBar` com `m` e `AnimatePresence`; (4) script idempotente `scripts/seed-super-acai-pratos.mjs` que baixa fotos culinárias livres, faz upload para Firebase Storage e grava `prod-029`..`prod-040`.

**Tech Stack:** React 18, TypeScript, MUI 5, `framer-motion` (`m` + `AnimatePresence` via `MotionLazy`), Vitest, Firebase Cloud Functions v2 (`functions/online-orders.js`), `firebase-admin` (Firestore + Storage).

## Global Constraints

- Imports em `.ts`/`.tsx` devem obedecer `perfectionist/sort-imports` e `perfectionist/sort-named-imports` (`order: 'asc', type: 'line-length'`).
- Sempre executar `./node_modules/.bin/eslint --fix <arquivos>`, `./node_modules/.bin/eslint --max-warnings=0 <arquivos>` e `./node_modules/.bin/tsc --noEmit` ao concluir alterações em `.ts`/`.tsx`.
- Idioma padrão de UI e mensagens: Português Brasil (`pt`).
- Projeto Firebase oficial: `checkout-shop-b5bb3`. Enterprise alvo do seed: `ent-super-acai` (slug: `super-acai`).

---

### Task 1: Regra Master "Loja Online Ativa" (Domínio, Cloud Functions, Status e Aviso no Admin)

**Files:**
- Modify: `src/sections/online-store/online-store-domain.ts:133-150`
- Modify: `src/sections/online-store/online-store-domain.test.ts:32-59`
- Modify: `functions/online-orders.js:268-276`
- Modify: `src/sections/public-store/public-store-helpers.ts:53-67`
- Modify: `src/sections/account/account-online-store-form.tsx:1070-1085`

**Interfaces:**
- Produces: `resolveOnlineStoreOpen(input: ResolveOpenInput): { isOpen: boolean; closedReason?: OnlineStoreClosedReason }` (ignora `hours` e `hasOpenCash`; exige apenas `hasEntitlement` e `enabled`).
- Produces: `getStoreOpenStatus(store: PublicStorefront | null): { isOpen: boolean; text: string }` (retorna `'Aberto agora'` quando `store.isOpen === true`).

- [ ] **Step 1: Atualizar testes unitários em `src/sections/online-store/online-store-domain.test.ts` (TDD — teste falhando primeiro)**

Substituir o bloco `describe('resolveOnlineStoreOpen', ...)` (linhas 32–59) por:

```ts
describe('resolveOnlineStoreOpen', () => {
  const base = {
    hasEntitlement: true,
    enabled: true,
    hours: [{ day: 3 as const, open: '10:00', close: '22:00' }],
    now: new Date('2026-11-18T17:00:00.000Z'),
    hasOpenCash: true,
    timeZone: 'America/Sao_Paulo',
  };

  it('open when enabled and entitled', () => {
    expect(resolveOnlineStoreOpen({ ...base, hours: [...base.hours] })).toEqual({ isOpen: true });
  });

  it('stays open outside configured openingHours when enabled (master rule)', () => {
    const closedHours = [{ day: 3 as const, open: '10:00', close: '12:00', closed: true }];
    expect(resolveOnlineStoreOpen({ ...base, hours: closedHours })).toEqual({ isOpen: true });
  });

  it('stays open without open cash session when enabled (master rule)', () => {
    expect(resolveOnlineStoreOpen({ ...base, hours: [...base.hours], hasOpenCash: false })).toEqual({
      isOpen: true,
    });
  });

  it('closedReason plan when missing entitlement', () => {
    expect(resolveOnlineStoreOpen({ ...base, hours: [...base.hours], hasEntitlement: false })).toEqual({
      isOpen: false,
      closedReason: 'plan',
    });
  });

  it('closedReason disabled when enabled is false', () => {
    expect(resolveOnlineStoreOpen({ ...base, hours: [...base.hours], enabled: false })).toEqual({
      isOpen: false,
      closedReason: 'disabled',
    });
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha com a regra antiga**

Run: `npx vitest run src/sections/online-store/online-store-domain.test.ts`
Expected: FAIL nos casos `stays open outside configured openingHours` e `stays open without open cash session`.

- [ ] **Step 3: Implementar regra master em `src/sections/online-store/online-store-domain.ts`**

Substituir `resolveOnlineStoreOpen` (linhas 133–150):

```ts
export function resolveOnlineStoreOpen(input: ResolveOpenInput): {
  isOpen: boolean;
  closedReason?: OnlineStoreClosedReason;
} {
  if (!input.hasEntitlement) {
    return { isOpen: false, closedReason: 'plan' };
  }
  if (!input.enabled) {
    return { isOpen: false, closedReason: 'disabled' };
  }
  return { isOpen: true };
}
```

- [ ] **Step 4: Replicar regra master em `functions/online-orders.js`**

Substituir `resolveOnlineStoreOpen` (linhas 268–276):

```js
function resolveOnlineStoreOpen(input) {
  if (!input.hasEntitlement) return { isOpen: false, closedReason: 'plan' };
  if (!input.enabled) return { isOpen: false, closedReason: 'disabled' };
  return { isOpen: true };
}
```

- [ ] **Step 5: Simplificar `getStoreOpenStatus` em `src/sections/public-store/public-store-helpers.ts`**

Substituir `getStoreOpenStatus` (linhas 53–67):

```ts
export function getStoreOpenStatus(store: PublicStorefront | null): {
  isOpen: boolean;
  text: string;
} {
  if (!store || !store.isOpen) {
    return { isOpen: false, text: 'Fechado no momento' };
  }
  return { isOpen: true, text: 'Aberto agora' };
}
```

- [ ] **Step 6: Adicionar nota informativa sobre a regra master em `src/sections/account/account-online-store-form.tsx`**

Logo abaixo de `<Typography variant="subtitle2">{t('onlineStore.fields.openingHours')}</Typography>` (linha ~1075), inserir:

```tsx
<Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: -1 }}>
  Os horários abaixo são exibidos apenas como referência informativa no perfil da loja. A
  disponibilidade para receber pedidos (loja online e QR Code de mesa) segue a regra master
  &quot;Loja online ativa&quot;.
</Typography>
```

- [ ] **Step 7: Rodar testes, ESLint e TypeScript**

Run:
```bash
npx vitest run src/sections/online-store/online-store-domain.test.ts
./node_modules/.bin/eslint --fix src/sections/online-store/online-store-domain.ts src/sections/online-store/online-store-domain.test.ts src/sections/public-store/public-store-helpers.ts src/sections/account/account-online-store-form.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/online-store/online-store-domain.ts src/sections/online-store/online-store-domain.test.ts src/sections/public-store/public-store-helpers.ts src/sections/account/account-online-store-form.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 100% PASS, 0 warnings, 0 errors.

- [ ] **Step 8: Commit Task 1**

```bash
git add src/sections/online-store/online-store-domain.ts src/sections/online-store/online-store-domain.test.ts functions/online-orders.js src/sections/public-store/public-store-helpers.ts src/sections/account/account-online-store-form.tsx
git commit -m "feat(online-store): regra master loja online ativa ignora horarios e caixa"
```

---

### Task 2: Banner PC — Paridade 1:1 de Foco Vertical + Altura Configurável (`bannerDesktopHeight`)

**Files:**
- Modify: `src/sections/public-store/public-store-helpers.ts`
- Modify: `src/api/firestore/platform.ts:75-78,265-268`
- Modify: `src/api/firestore/online-orders.ts:124-127`
- Modify: `functions/online-orders.js:451-456,865-873`
- Modify: `src/sections/account/account-online-store-form.tsx:56-62,111-116,214-218,281-286,464-595,643-745`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx:709-755`

**Interfaces:**
- Produces: `export type BannerDesktopHeight = 'compact' | 'medium' | 'fullscreen';`
- Produces: `export function getBannerDesktopAspectRatio(height?: BannerDesktopHeight): string` em `src/sections/public-store/public-store-helpers.ts`.

- [ ] **Step 1: Exportar `BannerDesktopHeight` e `getBannerDesktopAspectRatio` em `src/sections/public-store/public-store-helpers.ts`**

Adicionar em `src/sections/public-store/public-store-helpers.ts`:

```ts
export type BannerDesktopHeight = 'compact' | 'medium' | 'fullscreen';

export function getBannerDesktopAspectRatio(height?: BannerDesktopHeight): string {
  if (height === 'compact') return '4 / 1';
  if (height === 'fullscreen') return '16 / 9';
  return '16 / 7';
}
```

- [ ] **Step 2: Tipar e mapear `bannerDesktopHeight` em `src/api/firestore/platform.ts` e `src/api/firestore/online-orders.ts`**

Em `src/api/firestore/platform.ts` (`OnlineStoreConfig`, linha ~77):
```ts
  bannerDesktopHeight?: 'compact' | 'medium' | 'fullscreen';
```
Em `mapOnlineStore` (linha ~267):
```ts
    bannerDesktopHeight:
      data.bannerDesktopHeight === 'compact' || data.bannerDesktopHeight === 'fullscreen'
        ? data.bannerDesktopHeight
        : 'medium',
```

Em `src/api/firestore/online-orders.ts` (`PublicStorefront`, linha ~126):
```ts
  bannerDesktopHeight?: 'compact' | 'medium' | 'fullscreen';
```

- [ ] **Step 3: Persistir e retornar `bannerDesktopHeight` em `functions/online-orders.js`**

Em `getPublicStorefront` (linha ~455):
```js
    bannerDesktopHeight:
      store.bannerDesktopHeight === 'compact' || store.bannerDesktopHeight === 'fullscreen'
        ? store.bannerDesktopHeight
        : 'medium',
```
Em `upsertOnlineStoreConfig` (linha ~872):
```js
    bannerDesktopHeight:
      onlineStore.bannerDesktopHeight === 'compact' ||
      onlineStore.bannerDesktopHeight === 'fullscreen'
        ? onlineStore.bannerDesktopHeight
        : 'medium',
```

- [ ] **Step 4: Atualizar `src/sections/account/account-online-store-form.tsx` com seletor de altura no PC e preview com `aspectRatio` 1:1**

1. Importar `getBannerDesktopAspectRatio` de `src/sections/public-store/public-store-helpers`.
2. Adicionar `bannerDesktopHeight: zod.enum(['compact', 'medium', 'fullscreen']).default('medium')` ao `OnlineStoreSchema`, `mapEnterpriseToForm`, `watch('bannerDesktopHeight')` e `config` no `onSubmit`.
3. Dentro de `{bannerFit === 'cover' && (...)}`, adicionar o seletor **"Altura do banner no PC"**:
```tsx
<Stack spacing={0.75}>
  <Typography variant="caption" color="text.secondary">
    Altura do banner no PC
  </Typography>
  <ToggleButtonGroup
    exclusive
    size="small"
    fullWidth
    disabled={!canEdit}
    value={bannerDesktopHeight}
    onChange={(_e, val) => {
      if (val) setValue('bannerDesktopHeight', val, { shouldDirty: true });
    }}
  >
    <ToggleButton value="compact">Compacto</ToggleButton>
    <ToggleButton value="medium">Médio (Padrão)</ToggleButton>
    <ToggleButton value="fullscreen">Tela cheia</ToggleButton>
  </ToggleButtonGroup>
</Stack>
```
4. No `renderStorefrontHeaderCard(mode)` (linhas ~708–738), substituir a altura fixa do desktop pelo mesmo `aspectRatio`:
```tsx
<Box
  sx={{
    position: 'relative',
    width: 1,
    ...(isMobilePreview
      ? { height: 190 }
      : { aspectRatio: getBannerDesktopAspectRatio(bannerDesktopHeight) }),
    overflow: 'hidden',
  }}
>
  <Box
    component="img"
    src={bannerPreview}
    alt="Prévia do banner"
    sx={{
      inset: 0,
      position: 'absolute',
      width: 1,
      height: 1,
      display: 'block',
      objectFit: 'cover',
      objectPosition: `${bannerPositionX}% ${bannerPositionY}%`,
    }}
  />
  <Box
    sx={{
      inset: 0,
      position: 'absolute',
      pointerEvents: 'none',
      background:
        'linear-gradient(180deg, rgba(0,0,0,0) 65%, rgba(0,0,0,0.22) 100%)',
    }}
  />
</Box>
```

- [ ] **Step 5: Atualizar o banner em `src/sections/public-store/view/public-storefront-view.tsx` para usar `getBannerDesktopAspectRatio`**

1. Importar `getBannerDesktopAspectRatio` de `../public-store-helpers`.
2. Substituir o bloco do banner em modo `cover` (linhas ~722–752) por:
```tsx
<Box
  sx={{
    position: 'relative',
    width: 1,
    height: { xs: 190, sm: 'auto' },
    aspectRatio: {
      xs: 'auto',
      sm: getBannerDesktopAspectRatio(store.bannerDesktopHeight),
    },
    overflow: 'hidden',
  }}
>
  <Box
    component="img"
    src={store.bannerUrl}
    alt={store.storeName}
    sx={{
      inset: 0,
      position: 'absolute',
      width: 1,
      height: 1,
      display: 'block',
      objectFit: 'cover',
      objectPosition: `${store.bannerPositionX ?? 50}% ${store.bannerPositionY ?? 50}%`,
    }}
  />
  <Box
    sx={{
      inset: 0,
      position: 'absolute',
      pointerEvents: 'none',
      background:
        'linear-gradient(180deg, rgba(0,0,0,0) 65%, rgba(0,0,0,0.22) 100%)',
    }}
  />
</Box>
```

- [ ] **Step 6: Rodar ESLint e TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/public-store/public-store-helpers.ts src/api/firestore/platform.ts src/api/firestore/online-orders.ts src/sections/account/account-online-store-form.tsx src/sections/public-store/view/public-storefront-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-store-helpers.ts src/api/firestore/platform.ts src/api/firestore/online-orders.ts src/sections/account/account-online-store-form.tsx src/sections/public-store/view/public-storefront-view.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 7: Commit Task 2**

```bash
git add src/sections/public-store/public-store-helpers.ts src/api/firestore/platform.ts src/api/firestore/online-orders.ts functions/online-orders.js src/sections/account/account-online-store-form.tsx src/sections/public-store/view/public-storefront-view.tsx
git commit -m "feat(online-store): paridade 1:1 do banner PC com foco vertical e altura configuravel"
```

---

### Task 3: Busca Animada Mobile (`PublicStoreSearchBar` com Framer Motion)

**Files:**
- Create: `src/sections/public-store/public-store-search-bar.tsx`
- Modify: `src/sections/public-store/view/public-storefront-view.tsx:1020-1091`

**Interfaces:**
- Produces: `export function PublicStoreSearchBar(props: PublicStoreSearchBarProps)` em `src/sections/public-store/public-store-search-bar.tsx`.

- [ ] **Step 1: Criar `src/sections/public-store/public-store-search-bar.tsx`**

```tsx
import { useRef, useState, useEffect } from 'react';
import { m, AnimatePresence } from 'framer-motion';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';

import { varAlpha } from 'src/theme/styles';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type PublicStoreSearchBarProps = {
  isMobile: boolean;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeCategory: string;
  allCategories: string[];
  categoryMenuOpen: boolean;
  onOpenCategoryMenu: (event: React.MouseEvent<HTMLElement>) => void;
};

export function PublicStoreSearchBar({
  isMobile,
  searchQuery,
  onSearchChange,
  activeCategory,
  allCategories,
  categoryMenuOpen,
  onOpenCategoryMenu,
}: PublicStoreSearchBarProps) {
  const [searchExpanded, setSearchExpanded] = useState(Boolean(searchQuery));
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchQuery && !searchExpanded) {
      setSearchExpanded(true);
    }
  }, [searchExpanded, searchQuery]);

  useEffect(() => {
    if (isMobile && searchExpanded) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [isMobile, searchExpanded]);

  const categoryButton = (
    <Button
      fullWidth
      variant="outlined"
      color="inherit"
      onClick={onOpenCategoryMenu}
      endIcon={
        <Iconify
          icon={categoryMenuOpen ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'}
          width={18}
          sx={{ color: 'primary.main', flexShrink: 0 }}
        />
      }
      sx={{
        height: 44,
        px: { xs: 1.5, sm: 2 },
        justifyContent: 'space-between',
        minWidth: 0,
        bgcolor: 'background.paper',
        borderRadius: 1.5,
        fontWeight: 700,
        color: 'text.primary',
        borderColor: (theme) => varAlpha(theme.vars.palette.grey['500Channel'], 0.24),
      }}
    >
      <Box
        component="span"
        sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
      >
        {activeCategory === 'all' ? allCategories[0] || 'Cardápio' : activeCategory}
      </Box>
    </Button>
  );

  if (!isMobile) {
    return (
      <Box
        display="grid"
        gridTemplateColumns="repeat(2, minmax(0, 1fr))"
        gap={1.25}
        alignItems="center"
      >
        {categoryButton}

        <TextField
          fullWidth
          size="small"
          placeholder="Buscar no cardápio..."
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Iconify icon="eva:search-fill" sx={{ color: 'primary.main' }} />
              </InputAdornment>
            ),
            endAdornment: searchQuery ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => onSearchChange('')}>
                  <Iconify icon="eva:close-fill" width={16} />
                </IconButton>
              </InputAdornment>
            ) : null,
          }}
          sx={{
            minWidth: 0,
            bgcolor: 'background.paper',
            borderRadius: 1.5,
            '& .MuiOutlinedInput-root': { height: 44, borderRadius: 1.5 },
          }}
        />
      </Box>
    );
  }

  const handleCloseMobileSearch = () => {
    onSearchChange('');
    setSearchExpanded(false);
  };

  return (
    <Box sx={{ position: 'relative', minHeight: 44 }}>
      <AnimatePresence mode="popLayout" initial={false}>
        {searchExpanded ? (
          <m.div
            key="mobile-search-input"
            initial={{ opacity: 0, scaleX: 0.2 }}
            animate={{ opacity: 1, scaleX: 1 }}
            exit={{ opacity: 0, scaleX: 0.2 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            style={{ width: '100%', transformOrigin: 'right center' }}
          >
            <TextField
              fullWidth
              size="small"
              inputRef={inputRef}
              placeholder="Buscar no cardápio..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  handleCloseMobileSearch();
                }
              }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Iconify icon="eva:search-fill" sx={{ color: 'primary.main' }} />
                  </InputAdornment>
                ),
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      size="small"
                      aria-label={searchQuery ? 'Limpar busca' : 'Fechar busca'}
                      onClick={() => {
                        if (searchQuery) {
                          onSearchChange('');
                          inputRef.current?.focus();
                        } else {
                          setSearchExpanded(false);
                        }
                      }}
                    >
                      <Iconify icon="eva:close-fill" width={18} />
                    </IconButton>
                  </InputAdornment>
                ),
              }}
              sx={{
                bgcolor: 'background.paper',
                borderRadius: 1.5,
                '& .MuiOutlinedInput-root': { height: 44, borderRadius: 1.5 },
              }}
            />
          </m.div>
        ) : (
          <m.div
            key="mobile-category-and-icon"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            style={{ width: '100%' }}
          >
            <Stack direction="row" spacing={1} alignItems="center">
              <Box sx={{ flex: 1, minWidth: 0 }}>{categoryButton}</Box>

              <IconButton
                aria-label="Buscar no cardápio"
                onClick={() => setSearchExpanded(true)}
                sx={{
                  width: 44,
                  height: 44,
                  flexShrink: 0,
                  borderRadius: 1.5,
                  bgcolor: 'background.paper',
                  border: (theme) =>
                    `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.24)}`,
                }}
              >
                <Iconify icon="eva:search-fill" width={20} sx={{ color: 'primary.main' }} />
              </IconButton>
            </Stack>
          </m.div>
        )}
      </AnimatePresence>
    </Box>
  );
}
```

- [ ] **Step 2: Integrar `PublicStoreSearchBar` em `src/sections/public-store/view/public-storefront-view.tsx`**

Importar `PublicStoreSearchBar` de `../public-store-search-bar` e substituir linhas ~1020–1090 por:

```tsx
<PublicStoreSearchBar
  isMobile={isMobile}
  searchQuery={searchQuery}
  onSearchChange={setSearchQuery}
  activeCategory={activeCategory}
  allCategories={allCategories}
  categoryMenuOpen={categoryMenuPopover.open}
  onOpenCategoryMenu={categoryMenuPopover.onOpen}
/>
```

Remover imports não utilizados em `public-storefront-view.tsx` caso `InputAdornment` não seja mais usado no arquivo (confirmar via ESLint).

- [ ] **Step 3: Rodar ESLint e TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/public-store/public-store-search-bar.tsx src/sections/public-store/view/public-storefront-view.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/public-store/public-store-search-bar.tsx src/sections/public-store/view/public-storefront-view.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 4: Commit Task 3**

```bash
git add src/sections/public-store/public-store-search-bar.tsx src/sections/public-store/view/public-storefront-view.tsx
git commit -m "feat(public-store): busca mobile animada com framer-motion"
```

---

### Task 4: Seed dos 12 Novos Pratos da Super Açaí + Deploy das Cloud Functions

**Files:**
- Create: `scripts/seed-super-acai-pratos.mjs`

- [ ] **Step 1: Criar `scripts/seed-super-acai-pratos.mjs`**

Script idempotente que:
1. Inicializa `firebase-admin` (`firestore` + `storage` no bucket `checkout-shop-b5bb3.appspot.com` / `checkout-shop-b5bb3.firebasestorage.app`).
2. Para cada um dos 12 pratos (`prod-029`..`prod-040`, SKUs `029`..`040`, `salePrice: 29.9`, `showOnline: true`, `servingTemperature: 'hot'`):
   - Baixa uma foto culinária semelhante livre de uso (Unsplash) com `fetch`.
   - Valida `res.ok` e `content-type` `image/*`.
   - Faz upload no Storage em `enterprises/ent-super-acai/products/prod-XXX.jpg` com `metadata.metadata.firebaseStorageDownloadTokens = randomUUID()` e monta a URL pública `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destPath)}?alt=media&token=${token}`.
   - Em caso de falha no upload ao Storage, faz fallback para a URL verificada do Unsplash.
3. Grava os 12 documentos via `db.batch()` com `{ merge: true }`.

- [ ] **Step 2: Executar o seed e validar no Firestore**

Run:
```bash
node scripts/seed-super-acai-pratos.mjs
```
Expected: `Seeded 12 products into enterprises/ent-super-acai/products` com URLs de imagem preenchidas.

- [ ] **Step 3: Deploy das Cloud Functions atualizadas (`online-orders.js`)**

Run:
```bash
firebase deploy --only functions:getPublicStorefront,functions:placeOnlineOrder,functions:upsertOnlineStoreConfig --project checkout-shop-b5bb3
```
Expected: Deploy concluído com sucesso para as 3 functions.

- [ ] **Step 4: Commit Task 4**

```bash
git add scripts/seed-super-acai-pratos.mjs
git commit -m "chore(seed): script de cadastro dos 12 pratos executivos e baixa caloria Super Açaí"
```

---

### Verificação Final (Verification Before Completion)

- [ ] Rodar `npx vitest run src/sections/online-store/online-store-domain.test.ts`
- [ ] Rodar `./node_modules/.bin/tsc --noEmit`
- [ ] Rodar `./node_modules/.bin/eslint --max-warnings=0` em todos os arquivos `.ts`/`.tsx` modificados
- [ ] Verificar `/p/super-acai` em viewport mobile (390×844) e desktop (1280×800) + `/dashboard/account/online-store`
