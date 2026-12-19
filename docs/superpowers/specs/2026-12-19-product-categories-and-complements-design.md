# Spec de Design — Gestão de Categorias (Modal) e Módulo Completo de Complementos de Produto

**Data:** 2026-12-19
**Status:** Aprovado em Brainstorming (aguardando revisão final do documento antes do plano de implementação)
**Escopo:** Gestão de Categorias via modal em `/dashboard/products/create|edit`, CRUD de Complementos com regras e associação a produtos em `/dashboard/products/` (aba `Complementos`), seleção de complementos no modal da vitrine `/p/:slug`, carrinho, checkout, validação/preço autoritativo em `functions/online-orders.js`, `firestore.rules` e exibição no Kanban/Comanda.

---

## 1. Contexto e Objetivos

Hoje, o cadastro de produtos (`/dashboard/products/create` e `/edit`) utiliza uma lista estática de categorias (`PRODUCT_CATEGORIES`) e não possui suporte a complementos/adicionais configuráveis por grupo de regras.

Esta entrega introduz:
1. **Modal "Nova categoria"** direto no formulário de criação/edição de produto, persistido por empresa em `enterprises/{enterpriseId}/productCategories`, permitindo criar, renomear e excluir categorias sem quebrar produtos legados.
2. **Módulo de Complementos** em `/dashboard/products/` (abas `Produtos | Complementos`) com Drawer lateral de criação/edição, lista de opções reordenável via drag & drop (`@dnd-kit`), modo de preço (`Preço por opção` ou `Mesmo preço`), regras flexíveis (`Obrigatório`, `Mais de uma opção`, `Mínimo`, `Máximo`, `Repetir a mesma opção`) e associação direta a produtos (`Produtos onde aparece`).
3. **Experiência completa do cliente em `/p/:slug` → Carrinho → Checkout → Pedido → Kanban/Comanda:** seleção de complementos no modal fullscreen do produto com busca interna, contadores de regra em tempo real, preço dinâmico e validação/cálculo autoritativo no servidor (`placeOnlineOrder`).

---

## 2. Modelo de Dados (Firestore) e Regras de Segurança

### 2.1 Coleções por Tenant (`enterprises/{enterpriseId}/...`)

**1. `productCategories/{id}`**
```ts
export type ProductCategory = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};
```

**2. `complementGroups/{id}`**
```ts
export type ComplementPricingMode = 'per_option' | 'same_price';

export type ComplementOption = {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  price: number; // 0 = grátis
  active: boolean;
};

export type ComplementGroup = {
  id: string;
  name: string;
  active: boolean;
  pricingMode: ComplementPricingMode;
  uniformPrice: number; // usado quando pricingMode === 'same_price'
  required: boolean;
  allowMultiple: boolean;
  minSelections: number; // 0..maxSelections (se required=true, >= 1)
  maxSelections: number; // >= 1 (se allowMultiple=false, forçado = 1)
  allowRepeat: boolean;  // só efetivo quando allowMultiple=true
  options: ComplementOption[]; // ordem do array define exibição
  productIds: string[];        // produtos vinculados a este grupo
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};
```

**3. Complementos Selecionados no Pedido (`OnlineOrderItem.complements`)**
```ts
export type SelectedProductComplement = {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  qty: number;
  unitPrice: number; // preço unitário efetivo da opção (0 se grátis)
};
```
Em `OnlineOrderItem`: adicionar `complements?: SelectedProductComplement[]` e `baseUnitPrice?: number`. `unitPrice` continua representando o valor unitário efetivo da linha (`baseUnitPrice + soma(complements)`), mantendo 100% de compatibilidade com totais, PDV, vendas e relatórios existentes.

### 2.2 Regras Firestore (`firestore.rules`)
Adicionar regras espelhadas às de `products` dentro de `match /enterprises/{enterpriseId}`:
- `match /productCategories/{id}`:
  - `allow read: if erpHasPerm(enterpriseId, 'products') || erpHasPerm(enterpriseId, 'pos') || erpHasPerm(enterpriseId, 'tables');`
  - `allow write: if erpHasPerm(enterpriseId, 'products');`
- `match /complementGroups/{id}`:
  - `allow read: if erpHasPerm(enterpriseId, 'products') || erpHasPerm(enterpriseId, 'pos') || erpHasPerm(enterpriseId, 'tables');`
  - `allow write: if erpHasPerm(enterpriseId, 'products');`

---

## 3. Motor de Regras Compartilhado (`complement-rules.ts`)

Arquivo puro e testável em `src/sections/inventory/product/complement-rules.ts` (com suite unitária em `complement-rules.test.ts`):

1. **`getEffectiveOptionPrice(group, option): number`**
   - Se `group.pricingMode === 'same_price'`, retorna `Math.max(0, group.uniformPrice)`.
   - Caso contrário (`'per_option'`), retorna `Math.max(0, option.price)`.
2. **`normalizeComplementGroupRules(rules)`**
   - Se `!allowMultiple`: `maxSelections = 1`, `allowRepeat = false`, `minSelections = required ? 1 : 0`.
   - Se `allowMultiple`: `maxSelections = Math.max(1, maxSelections)`, `minSelections = required ? Math.max(1, Math.min(minSelections, maxSelections)) : Math.max(0, Math.min(minSelections, maxSelections))`.
3. **`formatComplementRuleSummary(group): string`**
   - Exemplos determinísticos:
     - `required=true, allowMultiple=true, min=5, max=5, allowRepeat=true` → `"Obrigatório: escolha de 5 a 5 unidades, podendo repetir"`
     - `required=false, allowMultiple=true, min=0, max=10, allowRepeat=true` → `"Opcional: escolha até 10 unidades, podendo repetir"`
     - `required=true, allowMultiple=false` → `"Obrigatório: escolha 1 opção"`
     - `required=false, allowMultiple=false` → `"Opcional: escolha até 1 opção"`
4. **`validateGroupSelection(group, countsByOptionId): { valid: boolean; totalSelected: number; missingCount: number; error?: string }`**
   - Soma quantidades selecionadas apenas de opções ativas.
   - Verifica `allowRepeat` (se `false`, cada opção pode ter no máximo `1`).
   - Verifica `totalSelected >= effectiveMin` e `totalSelected <= effectiveMax`.
5. **`buildCartLineKey(productId, complements, notes): string`**
   - Gera chave determinística estável para diferenciar o mesmo produto com combinações distintas de complementos ou observações na sacola.

---

## 4. Detalhamento de UI — Admin (`/dashboard/products/`)

### 4.1 Modal "Nova categoria" (`product-category-manager-dialog.tsx` + `product-form.tsx`)
- Em `product-form.tsx`, ao lado do `<Field.Select name="category">`, botão `+ Nova categoria` abre `ProductCategoryManagerDialog`.
- O modal permite:
  - Criar nova categoria (nome obrigatório, evita duplicata case-insensitive) → grava em `productCategories` e **seleciona automaticamente** a categoria criada no formulário.
  - Listar categorias personalizadas cadastradas com ações inline de **editar nome** e **excluir** (com confirmação).
- O `<Field.Select name="category">` une categorias do Firestore + categorias existentes em produtos da empresa + lista padrão inicial, garantindo retrocompatibilidade total.

### 4.2 Aba `Complementos` em `/dashboard/products/` (`product-list-view.tsx` + `complement-list-panel.tsx`)
- No topo de `ProductListView`, adicionar abas principais **`Produtos`** | **`Complementos`** (padrão visual Minimals `Tabs`, preservando todo o CRUD de produtos na aba `Produtos`).
- Na aba **`Complementos`**:
  - Busca rápida por nome do grupo ou nome de qualquer opção (`Buscar complemento ou opção`).
  - Lista de grupos com:
    - `Switch` inline de status Ativo/Pausado no delivery (atualiza direto no Firestore com `toast`).
    - Nome do grupo, resumo das opções em caption, resumo de regra (`Obrigatório 5/5`, `Opcional até 10`) e badge com contagem de produtos vinculados.
    - Botões editar / duplicar / excluir.
  - Botão **`+ Novo complemento`** (no cabeçalho e rodapé da lista).

### 4.3 Drawer Lateral `Novo/Editar complemento` (`complement-form-drawer.tsx`)
Drawer à direita (`anchor="right"`, largura responsiva `xs: 100%, sm: 540px`) com:
1. **Cabeçalho:** `Novo complemento` ou `Editar complemento` + botão fechar `X`.
2. **Dados principais:** campo `Nome` + seletor `Status no delivery` (`Ativo` / `Pausado`).
3. **Seção `Opções`:**
   - Seletor de modo de preço: **`Preço por opção`** | **`Mesmo preço`**.
   - Quando `Mesmo preço`: exibe campo `Preço de cada opção` (R$) sincronizado visualmente nos itens.
   - Lista de opções reordenável via **`@dnd-kit/core` + `@dnd-kit/sortable`** (suporte a mouse, touch e teclado: Espaço para pegar/soltar, Setas para mover, Esc para cancelar).
   - Cada item da opção contém: alça de arrastar (`⠿`), campo `Nome`, campo `Preço (R$)` (somente leitura/espelhado se `Mesmo preço`), seletor `Ativo`/`Pausado`, botão lixeira, e collapse **`Mais detalhes`** com `Descrição curta` e upload/URL de imagem no Firebase Storage (`enterprises/{enterpriseId}/complements/{optionId}`).
   - Botão **`+ Nova opção`**.
4. **Seção `Regras`:**
   - Switch **`Obrigatório`** (*"O cliente precisa escolher para seguir com o pedido"*).
   - Switch **`Mais de uma opção`** (*"O cliente pode escolher várias opções diferentes"*), exibindo campos numéricos **`Mínimo`** e **`Máximo`** quando ligado.
   - Switch **`Repetir a mesma opção`** (*"O cliente pode pedir a mesma opção mais de uma vez, como 2 porções de bacon"*), habilitado quando `Mais de uma opção` estiver ligado.
   - Texto resumo dinâmico em tempo real gerado por `formatComplementRuleSummary`.
5. **Seção `Produtos onde aparece`:**
   - Campo de busca (`Busque pelo nome do produto`) com resultados clicáveis para associar produtos ao grupo.
   - Lista dos produtos vinculados (nome + categoria) com botão **`Remover`**.
6. **Rodapé fixo:** `Cancelar` + botão primário **`Salvar complemento`**.

### 4.4 Seção `Complementos vinculados` em `product-form.tsx`
- Card/seção no formulário de criar/editar produto listando os grupos de complementos da empresa (com busca e checkboxes) para vincular/desvincular grupos ao produto atual. Ao salvar o produto, sincroniza `productIds` nos grupos modificados.

---

## 5. Detalhamento — Vitrine (`/p/:slug`), Carrinho, Backend e Kanban

### 5.1 Modal Fullscreen da Vitrine (`product-complements-selector.tsx` + `public-storefront-view.tsx`)
- Quando o produto possui grupos de complementos ativos vinculados:
  - Exibe `"A partir de {fCurrency(product.salePrice)}"`.
  - Exibe campo **`Pesquisar`** para filtrar opções pelo nome/descrição dentro do modal.
  - Renderiza cada grupo de complemento ativo com:
    - Nome do grupo, pílula de regra (`Obrigatório` ou `Escolha até N opções`) e contador (`0 / 10`, `5 / 5`), mudando para cor `success` quando a regra está atendida.
    - Opções ativas com miniatura opcional (`56x56`), nome, descrição curta, preço (`+R$ 7,90` quando > 0; `Grátis` ou omitido quando 0) e controle:
      - `allowRepeat=true`: botão `+` que expande para `[- qtd +]` (bloqueia `+` ao atingir `maxSelections`).
      - `allowRepeat=false && allowMultiple=true`: botão toggle `+` / `✓` (bloqueia novas opções ao atingir `maxSelections`).
      - `allowMultiple=false`: seleção única (radio) trocando para a opção clicada.
  - Rodapé fixo: `[- 1 +]` à esquerda + botão **`Adicionar {fCurrency((basePrice + complementsSum) * qty)}`**, desabilitado enquanto existir grupo obrigatório incompleto (com indicação clara de quais grupos faltam).

### 5.2 Carrinho e Checkout (`public-cart-context.tsx`, `checkout-step-bag.tsx`, `checkout-step-summary.tsx`)
- `PublicCartLine` ganha `lineKey: string`, `baseUnitPrice: number` e `complements?: SelectedProductComplement[]`.
- Métodos `updateQty`, `removeLine` e `updateLine` operam por `lineKey` (com fallback por `productId` quando chamado em fluxos sem complementos).
- Na vitrine, o badge `{totalQty}x na sacola` no card do produto soma todas as linhas daquele `productId`.
- No Step 1 (`Sua sacola`) e Step 4 (`Resumo do pedido`), cada linha exibe abaixo do nome a lista resumida dos complementos escolhidos (ex.: `+ 2x Ovomaltine (+R$ 5,98), 1x Morango (+R$ 1,99), 2x Leite em pó`).

### 5.3 Backend (`functions/online-orders.js`) e Exibição no Kanban/Comanda
- **`getPublicStorefront`:** busca `enterprises/{enterpriseId}/complementGroups` onde `active === true`, filtra `options` ativas, ordena por `sortOrder`, e retorna `complementGroups` no payload do storefront.
- **`placeOnlineOrder`:**
  - Aceita `complements?: Array<{ groupId: string; optionId: string; qty: number }>` em cada item.
  - Carrega os `complementGroups` ativos vinculados ao `productId`, valida obrigatoriedade, `minSelections`, `maxSelections` e `allowRepeat` no servidor, calcula o preço autoritativo de cada opção (`uniformPrice` ou `option.price`), soma ao `unitPrice` do produto e grava `baseUnitPrice` + `complements` no item do pedido.
- **Kanban e Comanda (`online-order-kanban-card.tsx`, `online-order-details-drawer.tsx`, `receipt-dialog.tsx`):** exibem os complementos de cada item logo abaixo do nome do produto.

---

## 6. Testes e Verificação

1. **Testes unitários (`vitest`):**
   - `src/sections/inventory/product/__tests__/complement-rules.test.ts`: normalização de regras, texto resumo dinâmico, cálculo de preço (`per_option` vs `same_price`), validação (`required`, `min`, `max`, `allowRepeat`), e determinismo de `buildCartLineKey`.
2. **Qualidade estática:**
   - `./node_modules/.bin/eslint --fix <arquivos>`
   - `./node_modules/.bin/eslint --max-warnings=0 <arquivos>`
   - `./node_modules/.bin/tsc --noEmit`
   - `node --check functions/online-orders.js`
3. **Deploy:**
   - `firebase deploy --only firestore:rules --project checkout-shop-b5bb3`
   - `firebase deploy --only functions:getPublicStorefront,functions:placeOnlineOrder --project checkout-shop-b5bb3`
