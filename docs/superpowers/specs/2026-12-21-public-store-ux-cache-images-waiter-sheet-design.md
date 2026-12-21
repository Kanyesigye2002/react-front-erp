# Design Spec: Melhorias de UX da Loja Pública (`/p/:slug/*`) — Cache de Catálogo, Imagens com Blur Sincronizado e BottomSheet do Garçom

**Data:** 2026-12-21
**Escopo:** Loja Pública (`/p/:slug/*`) + Cloud Function `getPublicOrderStatus` (`loadPublicTableStatus`)
**Status:** Aprovado no brainstorming — aguardando revisão final da spec antes do plano de implementação

---

## 1. Contexto e Problemas Resolvidos

Na vitrine pública (`/p/:slug/*`), três pontos de usabilidade foram identificados:

1. **Refetch e skeleton repetidos entre telas:** `PublicStorefrontView`, `PublicCheckoutView` e `PublicOrdersView` invocam `getPublicStorefrontCf(slug)` separadamente em cada montagem de rota. Ao navegar da vitrine para o checkout (ou voltar para a vitrine), o catálogo é buscado novamente e o skeleton é reexibido.
2. **Imagens fora do padrão do sistema:** Os pontos de imagem em `/p/:slug/*` usam `<Box component="img" />` diretamente em vez do componente padrão `Image` (`src/components/image`, baseado em `LazyLoadImage` com `effect="blur"` e `placeholderSrc`), causando carregamento abrupto e piscadas ao rolar ou abrir modais/checkout.
3. **Botão "Garçom" direto e sem persistência visual de atendimento:** O botão "Garçom" dispara `waiter_call` imediatamente sem oferecer escolha de ações (ex.: chamar garçom vs fechar conta) e perde o estado visual logo após o clique, sem refletir se o garçom já atendeu o chamado no ERP.

---

## 2. Arquitetura e Componentes

### 2.1 Cache de Catálogo Compartilhado (`PublicStorefrontProvider`)

- **Arquivo novo:** `src/sections/public-store/public-storefront-context.tsx`
- **Montagem:** Em `src/routes/sections/public-store.tsx`, envolvendo `<Outlet />` junto a `PublicCartProvider`, mantendo o estado em memória durante toda a navegação entre:
  - `/p/:slug`
  - `/p/:slug/mesa/:tableCode`
  - `/p/:slug/checkout`
  - `/p/:slug/mesa/:tableCode/checkout`
  - `/p/:slug/orders`
  - `/p/:slug/order/:orderId`
- **Contrato do hook `usePublicStorefront(slug: string)`:**
  - `store: PublicStorefront | null` — valor em cache para o `slug` atual.
  - `loading: boolean` — `true` **somente** quando não há `store` em cache para `slug` e o fetch inicial está em andamento. Nunca volta a `true` após a primeira carga bem-sucedida daquele `slug` na sessão.
  - `error: unknown | null` — erro da carga inicial (se ocorrer).
  - `refreshStorefront: (options?: { silent?: boolean }) => Promise<PublicStorefront | null>` — permite revalidação explícita (em modo `silent: true`, atualiza cache sem exibir skeleton).
  - `hydrateStore: (slug: string, data: PublicStorefront) => void` — opcional para hidratar cache se um `location.state.store` válido já estiver disponível.
- **Deduplicação:** Um `Map<string, Promise<PublicStorefront>>` interno (`inFlightRef`) garante que chamadas concorrentes para o mesmo `slug` compartilhem a mesma promise, evitando requisições duplicadas.
- **Integração nas views:**
  - `PublicStorefrontView`: remove `useState` local de `store`/`loading` e consome `usePublicStorefront(slug)`. O `StorefrontSkeleton` é exibido apenas na primeira carga sem cache.
  - `PublicCheckoutView`: consome `usePublicStorefront(slug)`. Caso `location.state?.store` exista e o cache ainda esteja vazio, hidrata o provider; se já houver cache, renderiza imediatamente sem `CheckoutSkeleton` nem refetch.
  - `PublicOrdersView`: no fluxo "Pedir novamente", reutiliza `store.products` do cache quando disponível e só chama `refreshStorefront()` se o cliente acessou `/orders` diretamente sem passar pela vitrine.

---

### 2.2 Padronização e Carregamento Sincronizado de Imagens

- **Componente padrão:** `Image` (`src/components/image/image.tsx`), que aplica `LazyLoadImage` com `effect="blur"` e `placeholderSrc="${CONFIG.site.basePath}/assets/placeholder.svg"`.
- **Substituição obrigatória nos 7 pontos de `/p/:slug/*`:**
  1. `src/sections/public-store/view/public-storefront-view.tsx`:
     - Banner da loja no modo `contain` (`Image` com `sx` garantindo `objectFit: 'contain'` na tag `img`).
     - Banner da loja no modo `cover` (`Image` ocupando 100% do container com `aspectRatio` responsivo).
     - Cards de produto na listagem da vitrine (`Image` com `effect="blur"` e transição hover preservada).
     - Imagem ampliada do produto no modal de detalhes (`Image` com `effect="blur"`).
     - Logo da loja (`Avatar` mantendo `imgProps={{ decoding: 'async' }}`).
  2. `src/sections/public-store/product-complements-selector.tsx`:
     - Miniaturas `56x56` das opções de complementos (`Image` com `effect="blur"`, `borderRadius: 1.25`).
  3. `src/sections/public-store/checkout/checkout-step-bag.tsx`:
     - Miniaturas dos itens na sacola (`Image` com `effect="blur"`).
     - Miniaturas dos produtos de sugestão/upsell na sacola (`Image` com `effect="blur"`).
- **Pré-carregamento sincronizado em background (`src/sections/public-store/public-store-image-preloader.ts`):**
  - Exporta `extractPublicStoreImageUrls(store: PublicStorefront): string[]` (função pura que coleta e deduplica URLs válidas na ordem de prioridade: `bannerUrl`, `logoUrl`, `products[].imageUrl` e `products[].complementGroups[].options[].imageUrl`).
  - Exporta `preloadPublicStoreImages(store: PublicStorefront): void`:
    - Mantém um `Set<string>` em módulo com URLs já pré-carregadas para evitar repetição.
    - Dispara carregamento assíncrono em fila com concorrência controlada (máximo 6 `window.Image` simultâneas, `decoding = 'async'`).
    - Invocado automaticamente pelo `PublicStorefrontProvider` uma única vez assim que `store` é armazenado em cache.
  - Benefício: as imagens entram no cache HTTP/memória do navegador em background logo após a primeira carga, garantindo abertura imediata e transição blur consistente ao rolar a vitrine, abrir modal de produto ou navegar para o checkout.

---

### 2.3 Botão Garçom, BottomSheet (`PublicWaiterActionSheet`) e Estado Ativo Persistente

#### 2.3.1 Backend (`functions/online-orders.js` + `src/api/firestore/online-orders.ts`)

- Em `loadPublicTableStatus` (`functions/online-orders.js`):
  - Extrair `pendingAlert` de `tableData.pendingAlert` (quando for objeto com `id` válido), expondo apenas campos públicos seguros:
    ```js
    pendingAlert:
      tableData.pendingAlert && typeof tableData.pendingAlert === 'object' && tableData.pendingAlert.id
        ? {
            id: String(tableData.pendingAlert.id),
            type: String(tableData.pendingAlert.type || 'waiter_call'),
            createdAt: String(tableData.pendingAlert.createdAt || ''),
          }
        : null,
    ```
  - Incluir `pendingAlert` no objeto `tableInfo` **antes** do retorno antecipado de `callerDigits.length < 10`. Assim, mesmo antes de o cliente fazer o primeiro pedido ou informar telefone, a mesa recebe o estado real do chamado.
- Em `src/api/firestore/online-orders.ts`:
  - Definir `export type PublicTablePendingAlert = { id: string; type: TableAttentionType; createdAt: string };`
  - Adicionar `pendingAlert?: PublicTablePendingAlert | null;` em `PublicTableSessionStatus['table']`.

#### 2.3.2 BottomSheet de Ações do Garçom (`src/sections/public-store/public-waiter-action-sheet.tsx`)

- **Componente:** `PublicWaiterActionSheet` usando MUI `Drawer` com `anchor="bottom"`, cantos superiores arredondados (`borderTopLeftRadius: 20`, `borderTopRightRadius: 20`), largura máxima `PUBLIC_STORE_MAX_WIDTH` centralizada e alça visual superior (drag handle).
- **Props:**
  - `open: boolean`
  - `onClose: () => void`
  - `tableNumber: string`
  - `activeAlert: PublicTablePendingAlert | null`
  - `hasOrders: boolean` (`(tableStatus?.orders?.length ?? 0) > 0`)
  - `callingWaiter: boolean`
  - `onCallWaiter: () => Promise<void>`
  - `onRequestCloseBill: () => void`
- **Regras de exibição e comportamento:**
  1. **Status ativo (quando `activeAlert` existe):** Exibe `Alert` (`severity="warning"`) no topo indicando que há um chamado aberto no sistema (com horário formatado `HH:mm` quando disponível) e que o atendimento será encerrado pelo garçom.
  2. **Ação 1 — "Chamar garçom":**
     - Sempre visível.
     - Se `activeAlert?.type === 'waiter_call'`, o card/botão fica destacado como ativo (`"Garçom chamado — a caminho"`) e desabilitado para evitar disparos duplicados.
     - Caso contrário, aciona `onCallWaiter()`, que chama `requestTableAttentionCf({ attentionType: 'waiter_call', ... })`, aplica atualização otimista em `tableStatus.table.pendingAlert`, exibe `toast.success` e fecha o BottomSheet.
  3. **Ação 2 — "Fechar conta":**
     - Visível **somente quando `hasOrders === true`**.
     - Ao clicar, fecha o BottomSheet e executa `onRequestCloseBill()`, abrindo o `PublicTableTrackerDrawer` no fluxo já existente de fechamento/pagamento (resumo, divisão da conta, gorjeta, Pix ou maquininha com o garçom).
     - Ao concluir o pagamento/solicitação dentro do `PublicTableTrackerDrawer`, `requestTableAttentionCf` retorna o novo alerta (`bill_payment_online` ou `bill_payment_table`), que também atualiza `tableStatus.table.pendingAlert` otimisticamente para manter o botão Garçom ativo até baixa no ERP.

#### 2.3.3 Estado Ativo do Botão Garçom e Sincronização com o ERP

- **Locais onde o botão é atualizado:**
  1. Banner de mesa em `PublicStorefrontView`.
  2. Cabeçalho do `PublicTableTrackerDrawer`.
- **Estado visual (helper compartilhado `getWaiterButtonState`):**
  - **Inativo (`!activeAlert`):** `variant="outlined"`, `color="inherit"`, ícone `solar:bell-bing-linear`, label `"Garçom"`.
  - **Ativo (`Boolean(activeAlert)`):** `variant="contained"`, `color="warning"`, ícone `solar:bell-bing-bold`, indicador visual pulsante sutil, label `"Garçom chamado"` (para `waiter_call`) ou `"Conta solicitada"` (para `bill_payment_online` / `bill_payment_table`).
  - Clicar no botão (ativo ou inativo) abre o `PublicWaiterActionSheet`.
- **Sincronização automática até encerramento no sistema:**
  - Em `PublicStorefrontView`, o polling de `loadTableStatus(true)` passa a rodar periodicamente (a cada 12s) enquanto `isTableMode` estiver ativo (independente de o cliente já ter pedido ou não).
  - Quando o garçom/atendente encerra o chamado no ERP (via `dismissTablePendingAlert`, que remove `pendingAlert` do documento da mesa no Firestore), o próximo ciclo de polling recebe `pendingAlert: null` e o botão retorna automaticamente ao estado inativo.

---

## 3. Tratamento de Erros e i18n

- Falhas em `getPublicStorefrontCf` ou `requestTableAttentionCf` continuam usando `toast.error(getFirebaseErrorMessage(error, fallback))` sem corromper o estado anterior.
- Caso o backend da Cloud Function `getPublicOrderStatus` ainda não tenha sido reimplantado no ambiente, `tableStatus.table.pendingAlert` será `undefined` e o fluxo otimista no cliente funciona sem erro de runtime; após o deploy da function, o estado passa a sincronizar com o servidor inclusive após recarregar a página.
- Textos novos adicionados em `src/locales/langs/{pt,en,es}/common.json` (com padrão PT-BR).

---

## 4. Estratégia de Verificação e Testes

1. **Testes unitários (Vitest):**
   - `public-store-image-preloader.test.ts`: extração, ordem de prioridade e deduplicação de URLs do catálogo (incluindo opções de complementos e ausência de URLs vazias).
   - `public-storefront-context.test.tsx` (ou helper puro de cache): garante que múltiplas chamadas/montagens para o mesmo `slug` realizam apenas 1 requisição e não reexibem estado de loading.
   - `public-waiter-action-sheet.test.ts`: valida regras de estado do botão Garçom (inativo vs `waiter_call` vs `bill_payment_*`), exibição condicional de "Fechar conta" apenas com `hasOrders: true` e bloqueio de reenvio quando `waiter_call` está ativo.
2. **Qualidade obrigatória do repositório:**
   - `./node_modules/.bin/eslint --fix <arquivos_alterados>`
   - `./node_modules/.bin/eslint --max-warnings=0 <arquivos_alterados>`
   - `./node_modules/.bin/tsc --noEmit`
3. **Observação de deploy backend:**
   - A alteração em `functions/online-orders.js` (`loadPublicTableStatus`) requer deploy da Cloud Function `getPublicOrderStatus` (`firebase deploy --only functions:getPublicOrderStatus`) para ativar a persistência/desativação via servidor em produção.
