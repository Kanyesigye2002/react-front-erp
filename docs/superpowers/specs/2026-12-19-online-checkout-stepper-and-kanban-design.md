# Spec de Design — Melhorias de Usabilidade na Vitrine Pública, Checkout em 4 Etapas e Kanban de Pedidos Online

**Data:** 2026-12-19
**Status:** Aprovado em Brainstorming (aguardando revisão final do documento antes do plano de implementação)
**Escopo:** Vitrine pública (`/p/:slug`), Checkout público (`/p/:slug/checkout`), Kanban de Pedidos Online (`/dashboard/pos/online-orders`) e suporte de domínio/Cloud Functions (`ready` + `scheduledFor`).

---

## 1. Contexto e Objetivos

A experiência atual de compra online e operação de pedidos já funciona ponta a ponta com Firebase Auth, Cloud Firestore e Cloud Functions, mas apresenta pontos de atrito em relação a fluxos consolidados de delivery:

1. **Vitrine (`/p/:slug`):** cada card de produto possui botão `Adicionar` e controles `+/-` inline, gerando ruído visual e duplicando a interação do modal fullscreen de detalhes/personalização.
2. **Checkout (`/p/:slug/checkout`):** é uma página longa única (~1900 linhas), misturando itens, identificação, endereço, pagamento e resumo na mesma rolagem.
3. **Kanban de Pedidos Online (`/dashboard/pos/online-orders`):**
   - As colunas atuais (`Pendentes`, `Em preparo`, `Em entrega`, `Finalizados`) não contemplam a etapa operacional intermediária **Pronto** (aguardando retirada ou entregador).
   - O filtro de período (`Hoje | 7 dias | Todos`) não separa pedidos imediatos de pedidos **Agendados** (futuros).
   - O alerta sonoro toca apenas uma vez na chegada, em vez de tocar uma campainha contínua enquanto existir pedido em **Em análise**.
   - As colunas no modo fixo usam largura rígida (`316px`) e altura calculada manualmente, não preenchendo largura e altura da tela de forma fluida como o Kanban padrão Minimals (`columnFixed = true`).

---

## 2. Arquitetura Escolhida (Abordagem A)

- **Vitrine:** simplificação do card em `src/sections/public-store/view/public-storefront-view.tsx`, tornando o card inteiro clicável para abrir o modal fullscreen já existente e exibindo estado visual de item selecionado na sacola.
- **Checkout em 4 etapas:** refatoração de `src/sections/public-store/view/public-checkout-view.tsx` como orquestrador leve de estado/etapas, extraindo 4 subcomponentes dedicados em `src/sections/public-store/checkout/`:
  - `checkout-step-bag.tsx` (Etapa 1 — Sua sacola)
  - `checkout-step-delivery.tsx` (Etapa 2 — Entrega e agendamento)
  - `checkout-step-payment.tsx` (Etapa 3 — Pagamento)
  - `checkout-step-summary.tsx` (Etapa 4 — Resumo do pedido)
  - `checkout-stepper-footer.tsx` (Indicador de 4 pontos + CTA fixo inferior)
- **Domínio e Cloud Functions:** evolução real em `functions/online-orders.js` e `src/api/firestore/online-orders.ts` para suportar:
  - Novo `fulfillmentStatus: 'ready'` (+ timestamp `readyAt`).
  - Novo campo opcional `scheduledFor?: string` (ISO 8601) em pedidos online.
- **Kanban de Pedidos Online:** atualização de `online-order-list-view.tsx`, `online-order-kanban-board.tsx`, `online-order-kanban-column.tsx`, `online-order-kanban-card.tsx` e `online-order-kanban-utils.ts` para 4 colunas ativas, filtro `Hoje | Agendado`, campainha em loop restrita à coluna `Em análise` e layout `columnFixed` ajustado à largura e altura da viewport.

---

## 3. Detalhamento por Módulo

### 3.1 Vitrine Pública (`/p/:slug`)

**Arquivo:** `src/sections/public-store/view/public-storefront-view.tsx`

- **Remoção de controles inline no card:** remover o bloco inferior com o botão `Adicionar` e os botões `+/-` de quantidade da listagem de produtos.
- **Abertura do modal fullscreen:** o card inteiro passa a acionar `handleOpenProduct(product)` ao clicar (quando `store.isOpen && !isTableBlocked`).
- **Indicação visual de produto na sacola:**
  - Quando `lineInCart` existe (`lineInCart.qty > 0`), o card exibe:
    - Borda destacada com `theme.vars.palette.primary.main` (`1.5px solid`).
    - Fundo sutil `varAlpha(theme.vars.palette.primary.mainChannel, 0.04)`.
    - Badge/pílula no topo do card mostrando a quantidade selecionada (ex.: `{lineInCart.qty}x na sacola` com ícone `solar:bag-check-bold`).
  - Ao clicar em um produto que já está na sacola, o modal fullscreen abre pré-preenchido com `qty = lineInCart.qty` e `itemNotes = lineInCart.notes || ''`, permitindo atualizar quantidade, editar observações ou remover do carrinho (quando quantidade = 0 ou botão remover).
- **Lightbox da imagem:** caso exista ação dedicada para ampliar a imagem, manter `e.stopPropagation()` para não abrir os dois modais simultaneamente.

---

### 3.2 Checkout em 4 Etapas (`/p/:slug/checkout`)

**Arquivos:**
- `src/sections/public-store/view/public-checkout-view.tsx`
- `src/sections/public-store/checkout/checkout-step-bag.tsx`
- `src/sections/public-store/checkout/checkout-step-delivery.tsx`
- `src/sections/public-store/checkout/checkout-step-payment.tsx`
- `src/sections/public-store/checkout/checkout-step-summary.tsx`
- `src/sections/public-store/checkout/checkout-stepper-footer.tsx`
- `src/sections/public-store/checkout-address-picker-dialog.tsx`
- `src/sections/public-store/public-store-validation.ts`

#### Shell Comum do Checkout
- **Header fixo:**
  - Botão voltar (`←`) à esquerda: nas etapas 2, 3 e 4 retorna à etapa anterior; na etapa 1 retorna para `/p/:slug`.
  - Título central dinâmico:
    1. `Sua sacola`
    2. `Entrega e agendamento`
    3. `Pagamento`
    4. `Resumo do pedido`
  - Ação à direita: botão texto `Limpar` exibido apenas na Etapa 1 (com confirmação ou limpeza direta quando houver itens).
- **Footer fixo inferior (`checkout-stepper-footer.tsx`):**
  - Indicador de 4 passos com pontos conectados por linha horizontal nos passos alcançados (`1 → 2 → 3 → 4`).
  - Botão CTA full-width com label da etapa atual:
    1. `Continuar para Endereço` (ou `Continuar para Entrega`)
    2. `Continuar para Pagamento`
    3. `Continuar para Resumo`
    4. `Finalizar Pedido`
- **Modo Mesa (`isTableMode`):** preservado intacto (não sofre regressão).

#### Etapa 1 — `Sua sacola` (`checkout-step-bag.tsx`)
- **Lista de itens:**
  - Miniatura do produto com ícone verde de editar (`solar:pen-bold`) no canto superior direito para editar observação do item inline/dialog.
  - Título + observação (se houver) + valor total da linha (`fCurrency(item.unitPrice * item.qty)`).
  - Botão `X` no canto superior direito para remover o item.
  - Controle compacto à direita: botão lixeira (quando `qty === 1`) ou `-` (quando `qty > 1`), valor da quantidade, e botão `+`.
- **Ação secundária:** botão texto centralizado `Adicionar mais itens` → navega para `/p/:slug`.
- **Bloco `Peça também`:**
  - Exibido quando existirem produtos em `store.products` que ainda não estejam na sacola.
  - Carrossel horizontal (`overflowX: 'auto'`) com até 8 produtos (miniatura quadrada arredondada, nome truncado em 2 linhas e preço).
  - Clicar em um card adiciona 1 unidade na sacola com `toast.success`.
  - **Sem campo de cupom** nesta demanda (YAGNI — não há modelo de cupom no backend).
- **Resumo parcial:**
  - `Subtotal`
  - `Taxa de entrega`: exibe `(a ser calculado)` quando `deliveryType === 'delivery'` e o endereço/taxa ainda não foi resolvido; exibe o valor formatado ou `Grátis` quando já resolvido.
  - `Total` em destaque.
- **Observações:** campo `Observações?` com placeholder `Observações sobre o pedido`.
- **Validação para avançar:** sacola não vazia e `subtotal >= minOrderAmount` (quando configurado pela loja).

#### Etapa 2 — `Entrega e agendamento` (`checkout-step-delivery.tsx`)
- **Identificação do cliente (quando `!verifiedCustomer`):**
  - Bloco compacto no topo com campos **Nome** e **Telefone**.
  - Ao completar 10–11 dígitos no telefone, executa `lookupPublicCustomerByPhoneCf` automaticamente e carrega os endereços salvos do cliente.
- **Modalidade de recebimento:**
  - Seletor `Entrega` / `Retirada` exibido quando a loja aceita ambas; caso aceite apenas uma, fixa automaticamente.
- **Endereços (quando `deliveryType === 'delivery'`):**
  - Botão outlined full-width **`Adicionar novo endereço`** com ícone de localização (`solar:map-point-bold`).
  - Lista de endereços salvos em cards clicáveis:
    - Título (Rua + Número), Bairro, Cidade - UF, CEP.
    - À direita: indicador radio selecionado/não selecionado, botão de editar (`solar:pen-outline`) e botão de excluir (`solar:trash-bin-trash-outline`).
  - **Modal `CheckoutAddressPickerDialog` evoluído:**
    - Botão outlined **`Usar minha localização`** usando `navigator.geolocation.getCurrentPosition` + reverse geocoding via Nominatim (`https://nominatim.openstreetmap.org/reverse?format=json&lat=...&lon=...`) para preencher automaticamente CEP, rua, bairro, cidade, UF e coordenadas (`lat`/`lng`).
    - Fallback completo por CEP (`useCepLookup`) e preenchimento manual dos campos.
    - Suporte a edição de endereço existente (além de criação).
  - Ao selecionar um endereço, calcula a taxa de entrega via `resolveDeliveryQuote` e bloqueia avanço se estiver fora da área de entrega configurada.
- **Agendamento (`Agora` vs `Agendar`):**
  - Toggle com duas opções:
    - **`Agora`** (`scheduleMode = 'now'`): exibe tempo estimado da loja (ex.: `20-30 min`).
    - **`Agendar`** (`scheduleMode = 'scheduled'`):
      - Seletor de **Data**: `Hoje` + próximos 7 dias.
      - Seletor de **Horário**: slots de 30 em 30 minutos a partir de `agora + 60 min` (para hoje) ou a partir do horário de abertura/08:00 (para dias futuros), respeitando `store.openingHours` quando definidos.
      - Gera `scheduledFor` em ISO 8601.
- **Validação para avançar:** Nome e Telefone válidos; se `delivery`, endereço completo e dentro da área de entrega; se `scheduled`, data e horário futuro selecionado.

#### Etapa 3 — `Pagamento` (`checkout-step-payment.tsx`)
- Lista de opções habilitadas pela loja em cards selecionáveis com radio:
  - **PIX Online** (quando `store.acceptOnlinePix && store.pixKey`)
  - **Métodos na entrega/retirada** (`store.paymentMethodsOnDelivery`: `pix`, `cash`, `credit_card`, `debit_card`) usando `PAYMENT_METHOD_CONFIG`, `PaymentMethodIcon` e `PaymentBrandLogos`.
- Quando `Dinheiro` (`cash`) está selecionado: exibe campo opcional `Troco para quanto?` com validação (`troco >= total` se preenchido).

#### Etapa 4 — `Resumo do pedido` (`checkout-step-summary.tsx`)
- **Blocos informativos com ícone à esquerda** (e botão sutil `Alterar` para retornar à etapa correspondente):
  1. **Entrega** (endereço completo formatado) ou **Retirada na loja** (endereço da loja).
  2. **Tempo de entrega** (`{estimatedMinutes} min` ou `Agendado: dd/MM às HH:mm`).
  3. **Pagamento** (rótulo do método selecionado + info de troco se dinheiro).
  4. **Suas informações** (`customerName` + `customerPhone`).
- **Itens do pedido:** lista limpa `(qty) Nome do produto` à esquerda e valor formatado à direita (com observação do item em caption quando houver).
- **Resumo financeiro:** `Subtotal`, `Taxa de entrega`, `Total` em destaque.
- **Submissão (`Finalizar Pedido`):**
  - Mantém o fluxo atual de verificação de telefone (`PublicPhoneVerifyDialog`) quando necessário.
  - Envia `placeOnlineOrderCf` incluindo `scheduledFor` (quando agendado) e redireciona para a tela de confirmação/acompanhamento.

---

### 3.3 Backend e Domínio (`ready` + `scheduledFor`)

**Arquivos:**
- `functions/online-orders.js`
- `src/api/firestore/online-orders.ts`
- `src/sections/public-store/order-progress-stepper.tsx`

- **Novo status `ready`:**
  - `OnlineOrderFulfillmentStatus` passa a incluir `'ready'`.
  - Em `functions/online-orders.js`, adicionar `'ready'` em `VALID_FULFILLMENT_STATUSES` e mapear `ready: 'readyAt'` em `stageFieldMap`.
  - Em `mapOnlineOrder`, mapear `readyAt?: string` e aceitar `'ready'` em `mapFulfillmentStatus`.
  - Em `updateOnlineOrderStatusCf`, atualizar a assinatura para aceitar `'accepted' | 'preparing' | 'ready' | 'out_for_delivery' | 'delivered'`.
  - Em `order-progress-stepper.tsx`, adicionar a etapa `Pronto` (rótulo `Pronto` / cor `info`) entre `Em preparo` e `Saiu para entrega` / `Entregue`.
- **Novo campo `scheduledFor`:**
  - `PlaceOnlineOrderInput`, `OnlineOrder` e `PublicOrderTracking` recebem `scheduledFor?: string`.
  - Em `functions/online-orders.js` (`placeOnlineOrder`): aceitar `scheduledFor` opcional; se enviado, validar formato ISO e garantir que representa uma data futura (tolerância de 5 minutos para latência de rede); gravar `scheduledFor` no documento `onlineOrders/{orderId}`.
  - Em `mapOnlineOrder` e `getPublicOrderStatus`, retornar `scheduledFor: optStr(data.scheduledFor)`.

---

### 3.4 Kanban de Pedidos Online (`/dashboard/pos/online-orders`)

**Arquivos:**
- `src/sections/pos/view/online-order-list-view.tsx`
- `src/sections/pos/online-order-kanban/online-order-kanban-utils.ts`
- `src/sections/pos/online-order-kanban/online-order-kanban-board.tsx`
- `src/sections/pos/online-order-kanban/online-order-kanban-column.tsx`
- `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx`
- `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx`
- `src/locales/langs/{pt,en,es}/common.json`
- `public/assets/sounds/order-bell.wav`

#### 4 Colunas Ativas
Ordem fixa no Kanban:
1. **`pending` — Em análise** (`color: 'error'`, ícone `solar:bell-bing-bold-duotone`)
2. **`preparing` — Em preparo** (`color: 'warning'`, ícone `solar:fire-bold-duotone`)
3. **`ready` — Pronto** (`color: 'info'`, ícone `solar:check-circle-bold-duotone`)
4. **`out_for_delivery` — Em entrega** (`color: 'success'`, ícone `solar:scooter-bold-duotone`)

- **Regras de transição (botão principal 1-clique + drag & drop):**
  - `pending` → `preparing` (`acceptOnlineOrderCf`) ou Recusar (`rejectOnlineOrderCf`).
  - `preparing` → `ready` (`updateOnlineOrderStatusCf(..., 'ready')`).
  - `ready` → `out_for_delivery` (`updateOnlineOrderStatusCf(..., 'out_for_delivery')`) quando `deliveryType === 'delivery'`; ou `delivered` (`updateOnlineOrderStatusCf(..., 'delivered')`) quando `deliveryType === 'pickup' || deliveryType === 'table'`.
  - `out_for_delivery` → `delivered` (`updateOnlineOrderStatusCf(..., 'delivered')`).
  - Arrastar de `pending` diretamente para `ready` ou `out_for_delivery` continua bloqueado (`must_accept_first`).
  - Arrastar para `pending` continua bloqueado (`cannot_revert_to_pending`).
- **Pedidos concluídos (`delivered`), recusados (`rejected`) ou cancelados (`cancelled`):** não ocupam coluna no Kanban ativo e permanecem visíveis na aba **Lista** (`viewMode === 'list'`).

#### Filtro de Período — Somente `Hoje` e `Agendado`
- Substitui `KanbanPeriodFilter` de `'today' | '7d' | 'all'` para `'today' | 'scheduled'`.
- **Regra determinística de classificação:**
  - `isScheduledFutureOrder(order, now)`: retorna `true` se `order.scheduledFor` for uma data ISO válida e `Date.parse(order.scheduledFor) > now.getTime()`.
  - Aba **`Agendado`**: retorna todos os pedidos ativos onde `isScheduledFutureOrder(order, now)` é `true` (ex.: agendados para hoje à noite ou amanhã).
  - Aba **`Hoje`**: retorna os pedidos ativos que **não** são futuros agendados (`!isScheduledFutureOrder(order, now)`) — ou seja, pedidos imediatos de hoje e pedidos agendados cujo horário já chegou.
- Cada aba exibe contador `<Label>` com a quantidade correspondente.
- Nos cards de pedidos agendados, exibir chip/badge de destaque com ícone de calendário/relógio (`Agendado: HH:mm` ou `dd/MM HH:mm`).

#### Efeito Sonoro de Campainha — Somente em `Em análise`
- Incorporar arquivo de áudio local em `public/assets/sounds/order-bell.wav` (evitando dependência externa/CORS em produção), com fallback para o sintetizador WebAudio (`playLoudOrderAlertSound`) caso a reprodução do `.wav` seja bloqueada ou falhe.
- **Lógica de loop:**
  - Hook ou `useEffect` na visão do Kanban monitora `pendingCount` (quantidade de pedidos na coluna `Em análise` visíveis para o tenant).
  - Enquanto `pendingCount > 0` e `!bellMuted`: toca o som imediatamente quando um novo pedido entra em `Em análise` e repete em intervalo de **6 segundos** (`window.setInterval(..., 6000)`).
  - Quando `pendingCount === 0` ou `bellMuted === true`: limpa imediatamente o intervalo e interrompe o áudio em reprodução.
- **Controle de mudo:** botão `IconButton` no cabeçalho da coluna **Em análise** (ícone `solar:volume-loud-bold` quando ativo, `solar:volume-cross-bold` quando silenciado), com tooltip explicativo e estado persistido em `localStorage` (`erp.onlineOrders.bellMuted`).

#### Layout `columnFixed = true` Ajustado na Largura e Altura da Tela
- Seguindo o padrão oficial do Kanban Minimals (`src/sections/kanban/view/kanban-view.tsx`):
  - No modo Kanban com `columnFixed === true`:
    - `DashboardContent` aplica `maxWidth={false}` e `sx={{ flex: '1 1 0', display: 'flex', flexDirection: 'column', overflow: 'hidden', pb: 0, height: { md: 'calc(100vh - var(--layout-header-desktop-height, 72px))' } }}`.
    - O container do Kanban usa `flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column'`.
    - O grid de colunas usa:
      - Desktop (`lg+`): `display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 'var(--column-gap)', flex: '1 1 auto', minHeight: 0, height: '100%'` — garantindo que as 4 colunas ocupem exatamente 100% da largura e 100% da altura disponível sem barra de rolagem horizontal desnecessária.
      - Mobile/Tablet (`xs`..`md`): `display: 'flex', flexDirection: 'row', overflowX: 'auto'` com largura mínima confortável (`300px`).
    - Dentro de cada `OnlineOrderKanbanColumn`: `height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column'`, com a lista `<ul>` dos cards recebendo `flex: '1 1 auto', minHeight: 0, overflowY: 'auto'` (scroll interno independente por coluna).
  - Mantém o switch `Colunas fixas` (iniciando em `true`) para alternar caso o operador prefira altura livre.

---

## 4. Internacionalização (i18n) e Padrões de Qualidade

- Adicionar/atualizar chaves em `src/locales/langs/pt/common.json`, `en/common.json` e `es/common.json` para:
  - Títulos/CTAs das 4 etapas do checkout e agendamento.
  - Colunas do Kanban (`Em análise`, `Em preparo`, `Pronto`, `Em entrega`), filtro `Hoje` / `Agendado`, ações (`Marcar Pronto`, `Concluir entrega`) e controle de som da campainha.
- Respeitar Skeleton Loading (`<Skeleton animation="wave" />`) em todas as telas públicas.
- Manter TypeScript estrito, `perfectionist/sort-imports` e zero warnings no ESLint.

---

## 5. Estratégia de Testes e Verificação

1. **Testes unitários (`vitest`):**
   - `src/sections/pos/online-order-kanban/online-order-kanban-utils.test.ts`:
     - Mapeamento das 4 colunas (`pending`, `preparing`, `ready`, `out_for_delivery`) e exclusão de `delivered`/`rejected`/`cancelled` do board.
     - Transições de drag & drop (incluindo `preparing → ready → out_for_delivery → delivered` e bloqueios de `pending`).
     - Filtro `today` vs `scheduled` com cenários de pedido imediato, pedido agendado para hoje à noite, pedido agendado para amanhã e pedido agendado cujo horário já chegou.
   - `src/sections/public-store/__tests__/public-store-validation.test.ts`:
     - Validação por etapa (Step 1 sacola/mínimo, Step 2 identificação + endereço + agendamento futuro, Step 3 pagamento + troco).
2. **Qualidade estática obrigatória:**
   - `./node_modules/.bin/eslint --fix <arquivos_alterados>`
   - `./node_modules/.bin/eslint --max-warnings=0 <arquivos_alterados>`
   - `./node_modules/.bin/tsc --noEmit`
   - `npx vitest run` nas suites alteradas.
3. **Verificação funcional:**
   - Smoke test em `/p/super-acai`, `/p/super-acai/checkout` e `/dashboard/pos/online-orders`.
   - Deploy das Cloud Functions atualizadas (`placeOnlineOrder`, `updateOnlineOrderStatus`, `getPublicOrderStatus`) para ativar `ready` e `scheduledFor` em produção/homologação.
