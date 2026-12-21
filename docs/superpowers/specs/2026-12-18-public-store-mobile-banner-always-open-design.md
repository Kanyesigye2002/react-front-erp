# Design Spec — Vitrine Pública: Busca Animada Mobile, Banner PC com Paridade 1:1, Regra Master de Loja Online e Seed de Pratos Super Açaí

**Data:** 2026-12-18  
**Escopo:** `/p/:slug`, `/p/:slug/mesa/:tableCode`, `/dashboard/account/online-store`, `functions/online-orders.js`, `scripts/seed-super-acai-pratos.mjs`

---

## 1. Objetivo

Entregar quatro melhorias coordenadas para a experiência da vitrine pública (com validação imediata em `/p/super-acai`):

1. **Usabilidade mobile na busca do cardápio:** no celular, exibir apenas o ícone de busca ao lado do seletor de categorias e animar a expansão para um input `fullWidth` via Framer Motion ao tocar.
2. **Paridade 1:1 do banner no PC + altura configurável:** eliminar o achatamento (`960×240`, 4:1) no desktop, garantir que o **Foco Vertical (`bannerPositionY`)** configurado em `/dashboard/account/online-store` corresponda exatamente ao resultado em `/p/:slug`, e oferecer controle de altura no PC (`compact`, `medium`, `fullscreen`).
3. **Regra master "Loja online ativa":** quando `onlineStore.enabled === true` (e o plano possuir entitlement `online_orders`), a loja pública e o QR Code de mesa ficam sempre disponíveis para receber pedidos, ignorando horários de atendimento e existência de caixa aberto no PDV.
4. **Cadastro inicial dos 12 novos pratos da Super Açaí (`ent-super-acai`):** 8 Pratos Executivos e 4 Pratos de Baixa Caloria com preço provisório padrão (`R$ 29,90`), acompanhamentos na descrição e fotos semelhantes armazenadas no Firebase Storage da empresa.

---

## 2. Arquitetura e Componentes

### 2.1. Busca animada no celular (`PublicStoreSearchBar`)

- **Arquivo novo:** `src/sections/public-store/public-store-search-bar.tsx`
- **Responsabilidade única:** renderizar a linha de filtro de categoria + busca do cardápio, isolando o estado de expansão mobile e as animações Framer Motion fora do `PublicStorefrontView`.
- **Interface de props:**
  ```ts
  type PublicStoreSearchBarProps = {
    isMobile: boolean;
    searchQuery: string;
    onSearchChange: (value: string) => void;
    activeCategory: string;
    allCategories: string[];
    categoryMenuOpen: boolean;
    onOpenCategoryMenu: (event: React.MouseEvent<HTMLElement>) => void;
  };
  ```
- **Comportamento Desktop (`!isMobile`):**
  - Mantém o grid atual `repeat(2, minmax(0, 1fr))` com o botão de categorias à esquerda e o `<TextField placeholder="Buscar no cardápio..." />` sempre visível à direita.
- **Comportamento Mobile (`isMobile`):**
  - Estado local `searchExpanded` (inicializado como `Boolean(searchQuery)`).
  - Utiliza `m` e `AnimatePresence` de `framer-motion` (suportados pelo `<MotionLazy>` global).
  - **Recolhido (`!searchExpanded`):** linha horizontal (`Stack direction="row" spacing={1}`) com botão de categorias ocupando `flex: 1` (`minWidth: 0`) e botão ícone de lupa (`44×44`, borda discreta alinhada ao botão de categorias, ícone `eva:search-fill` em `primary.main`, `aria-label="Buscar no cardápio"`).
  - **Expandido (`searchExpanded`):** `AnimatePresence mode="popLayout" initial={false}` substitui a linha pelo container animado `<m.div>` em largura total (`width: '100%'`), com `initial={{ opacity: 0, scaleX: 0.2 }}`, `animate={{ opacity: 1, scaleX: 1 }}`, `exit={{ opacity: 0, scaleX: 0.2 }}`, `style={{ transformOrigin: 'right center' }}`, `transition={{ type: 'spring', stiffness: 420, damping: 32 }}`.
  - O `<TextField fullWidth autoFocus />` recebe foco automático ao expandir.
  - Botão de ação no `endAdornment`: se `searchQuery` estiver preenchido, limpa o texto mantendo o foco; ao clicar em fechar (ícone `eva:close-fill` quando vazio, ou botão voltar no `startAdornment`) ou pressionar `Escape`, limpa `searchQuery` e recolhe `searchExpanded` para `false`.
- **Integração:** `src/sections/public-store/view/public-storefront-view.tsx` substitui o bloco inline (linhas ~1020–1090) por `<PublicStoreSearchBar ... />`.

---

### 2.2. Banner PC — Paridade 1:1 de Foco Vertical e Altura Configurável

- **Causa raiz do bug atual:** em `public-storefront-view.tsx`, o container do banner em modo `cover` usa altura fixa `height: { xs: 190, sm: 240 }` dentro de `PUBLIC_STORE_MAX_WIDTH = 960` (proporção 4:1 no PC). Já no preview de `account-online-store-form.tsx`, o card desktop renderiza em ~440px de largura com `height: 240` (proporção ~1.8:1). Como as proporções diferem radicalmente, o mesmo `objectPosition: X% Y%` corta áreas completamente diferentes entre preview e vitrine real.
- **Novo campo de configuração:** `bannerDesktopHeight?: 'compact' | 'medium' | 'fullscreen'` (default: `'medium'`).
  - Persistido em `enterprises/{enterpriseId}.onlineStore.bannerDesktopHeight`.
  - Tipado em:
    - `OnlineStoreConfig` (`src/api/firestore/platform.ts`)
    - `PublicStorefront` e `UpsertOnlineStoreConfigInput` (`src/api/firestore/online-orders.ts`)
    - `OnlineStoreSchema` e `mapEnterpriseToForm` (`src/sections/account/account-online-store-form.tsx`)
    - `upsertOnlineStoreConfig` e `getPublicStorefront` (`functions/online-orders.js`)
- **Helper compartilhado (`src/sections/public-store/public-store-helpers.ts`):**
  ```ts
  export type BannerDesktopHeight = 'compact' | 'medium' | 'fullscreen';

  export function getBannerDesktopAspectRatio(height?: BannerDesktopHeight): string {
    if (height === 'compact') return '4 / 1';      // ~240px em 960px
    if (height === 'fullscreen') return '16 / 9';  // ~540px em 960px (capa ampla widescreen)
    return '16 / 7';                               // ~411px em 960px (padrão equilibrado ~2.3:1)
  }
  ```
- **Renderização unificada (Vitrine `/p/:slug` e Preview Desktop em `/dashboard/account/online-store`):**
  - Em modo `bannerFit === 'cover'`:
    - **Celular (`xs` / mobile preview):** mantém `height: 190` (comportamento já validado pelo usuário).
    - **PC (`sm+` / desktop preview):** usa `height: 'auto'` + `aspectRatio: getBannerDesktopAspectRatio(bannerDesktopHeight)` com `<img>` em `position: 'absolute', inset: 0, width: 1, height: 1, objectFit: 'cover', objectPosition: '${bannerPositionX}% ${bannerPositionY}%'`.
  - Em modo `bannerFit === 'contain'`: mantém `width: 1, height: 'auto', objectFit: 'contain'` (altura natural sem corte).
  - Como o preview desktop no admin e a vitrine real passam a compartilhar o **mesmo `aspectRatio`**, o slider **Foco Vertical (PC e Celular)** reflete 1:1 o enquadramento final no PC.
- **UI em `/dashboard/account/online-store`:**
  - Quando `bannerFit === 'cover'`, exibir um `ToggleButtonGroup` **"Altura do banner no PC"** com 3 opções:
    - `Compacto` (`compact`)
    - `Médio (Padrão)` (`medium`)
    - `Tela cheia` (`fullscreen`)
  - Atualiza o preview desktop em tempo real e salva junto no `upsertOnlineStoreConfigCf`.

---

### 2.3. Regra Master "Loja Online Ativa" (Catálogo Online e QR Code Mesa)

- **Regra de domínio (`functions/online-orders.js` e `src/sections/online-store/online-store-domain.ts`):**
  - `resolveOnlineStoreOpen(input)` passa a aplicar exclusivamente a regra master:
    1. Se `!input.hasEntitlement` → `{ isOpen: false, closedReason: 'plan' }`
    2. Se `!input.enabled` → `{ isOpen: false, closedReason: 'disabled' }`
    3. Caso contrário → `{ isOpen: true }`
  - Removidos os bloqueios por `outside_hours` e `no_open_cash` na abertura da vitrine e na criação de pedidos (`getPublicStorefront` e `placeOnlineOrder`).
  - **QR Code Mesa (`/p/:slug/mesa/:tableCode`):** segue a mesma regra master (`enabled === true`). Nunca fecha por horário nem por caixa fechado; só bloqueia se a loja online estiver desativada (`enabled === false`), ou se a mesa específica estiver pausada/desabilitada manualmente (`acceptTableOrders === false` ou `table.acceptingOrders === false`).
  - **Nota sobre fechamento/venda no PDV:** o vínculo com `cashSessionId` na conversão de pedido para venda (`completeOnlineOrder` no PDV) permanece inalterado — apenas a **recepção** de pedidos online e de mesa deixa de exigir caixa aberto.
- **Status visual (`src/sections/public-store/public-store-helpers.ts`):**
  - `getStoreOpenStatus(store)`: quando `store?.isOpen === true`, retorna `{ isOpen: true, text: 'Aberto agora' }` (sem depender do horário de fechamento do dia).
- **Admin (`/dashboard/account/online-store`):**
  - Manter a seção de horários de atendimento para fins informativos no perfil da loja, adicionando um aviso claro (`Typography` caption / `Alert` info) de que **"Loja online ativa" é a regra master** e os horários cadastrados são apenas informativos para os clientes.
- **Testes unitários:**
  - Atualizar `src/sections/online-store/online-store-domain.test.ts` cobrindo:
    - Loja aberta mesmo fora do horário configurado quando `enabled: true` e `hasEntitlement: true`.
    - Loja aberta mesmo com `hasOpenCash: false` quando `enabled: true` e `hasEntitlement: true`.
    - Loja fechada com `closedReason: 'disabled'` quando `enabled: false`.
    - Loja fechada com `closedReason: 'plan'` quando `hasEntitlement: false`.
- **Deploy backend:**
  - Deploy das Cloud Functions modificadas (`getPublicStorefront`, `placeOnlineOrder`, `upsertOnlineStoreConfig`) no projeto `checkout-shop-b5bb3`.

---

### 2.4. Seed dos 12 Novos Pratos da Super Açaí (`ent-super-acai`)

- **Arquivo novo:** `scripts/seed-super-acai-pratos.mjs`
- **Idempotência:** grava em `enterprises/ent-super-acai/products/prod-029` até `prod-040` usando `{ merge: true }` (sem afetar os 28 produtos existentes `prod-001` a `prod-028`).
- **Campos padrão em todos os 12 produtos:**
  - `type: 'finished'`
  - `unit: 'un'`
  - `salePrice: 29.9` (preço provisório padrão para edição posterior)
  - `showOnline: true`
  - `active: true`
  - `servingTemperature: 'hot'`
- **Lista de produtos:**
  - **Categoria `Pratos Executivos`** (descrição: `Acompanha: arroz, feijão, batata frita, farofa e salada de maionese.` — exceto Bife a cavalo que inclui `ovo frito`):
    1. `029` — Bife acebolado com creme ao queijo
    2. `030` — Bife a cavalo (`Acompanha: ovo frito, arroz, feijão, batata frita, farofa e salada de maionese.`)
    3. `031` — Parmegiana de frango
    4. `032` — Parmegiana de carne
    5. `033` — Filé de dourada na chapa
    6. `034` — Filé de frango na chapa
    7. `035` — Pescada Gó empanada na farinha Panko
    8. `036` — Filé de frango empanado
  - **Categoria `Baixa Caloria`** (descrição: `Acompanha: arroz integral com chia, feijão, batata doce, farofa e salada (leguminosas, alface e tomate).`):
    9. `037` — Filé de frango na chapa (Baixa Caloria)
    10. `038` — Bife acebolado (Baixa Caloria)
    11. `039` — Filé de dourada na chapa (Baixa Caloria)
    12. `040` — Omelete de seletos
- **Pipeline de imagens:**
  - Cada produto mapeia para uma URL verificada de foto culinária livre de uso (Unsplash/Pexels) semelhante ao prato.
  - O script faz download da imagem em memória, valida `Content-Type: image/*`, realiza upload para o Firebase Storage (`enterprises/ent-super-acai/products/prod-XXX.jpg`) com `firebaseStorageDownloadTokens` via `firebase-admin/storage`, e grava a URL pública de download no campo `imageUrl` do documento Firestore.
  - Em caso de falha pontual no download ou upload de um item, registra o aviso no log sem interromper os demais produtos e faz fallback seguro para a URL externa verificada (ou omite `imageUrl` apenas se o download também falhar).

---

## 3. Verificação e Qualidade

- `eslint --fix` e `eslint --max-warnings=0` em todos os arquivos `.ts`/`.tsx` criados ou editados.
- `tsc --noEmit` com zero erros.
- `vitest run src/sections/online-store/online-store-domain.test.ts` passando 100%.
- Deploy das Cloud Functions (`firebase deploy --only functions:getPublicStorefront,functions:placeOnlineOrder,functions:upsertOnlineStoreConfig --project checkout-shop-b5bb3`).
- Execução do script `scripts/seed-super-acai-pratos.mjs` e conferência dos 12 documentos + fotos gravados em `enterprises/ent-super-acai/products`.
- Teste visual em navegador (mobile e desktop) em `/p/super-acai` e `/dashboard/account/online-store`.
