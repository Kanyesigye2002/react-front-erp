# Design Spec — Notinha (Cupom Não Fiscal) e Impressão em `/dashboard/pos/online-orders`

**Data:** 2026-12-19
**Subsistema:** 1 de 2 (Subsistema 2 — WhatsApp Auto-resposta + Agente IA por Tenant será especificado em ciclo próprio)
**Escopo:** Configuração da Notinha (Cupom Não Fiscal 80mm/58mm) em `/dashboard/account/fiscal`, motor único de renderização térmica (`OrderTicketRenderer`), modal de impressão com 2 vias (Pedido/Entregador + Cozinha) e separação em dois botões (**Imprimir Pedido** e **Nota Fiscal**) em `/dashboard/pos/online-orders`.

---

## 1. Problema e Objetivos

Hoje `/dashboard/pos/online-orders` possui apenas um botão de impressão (`onPrintReceipt`) que abre o `ReceiptDialog` vinculado à `Sale`. Isso cria três limitações operacionais:

1. Pedidos ainda **pendentes** (sem `saleId`) não podem ser impressos como comanda/notinha.
2. Não há separação clara entre **via operacional (Notinha — Cozinha / Entregador / Cliente)** e **documento fiscal (DANFE NFC-e)**.
3. A loja não consegue configurar quais seções/campos aparecem na notinha nem a ordem das partes (como cabeçalho com tarja invertida, dados do cliente, endereço/previsão, complementos/observações em destaque, status `PAGO ONLINE` / `COBRAR NA ENTREGA` / `COBRAR NA COMANDA`, rodapé e QR Code).

### Objetivos

- Adicionar um card **Notinha (Cupom Não Fiscal)** em `/dashboard/account/fiscal` com 2 perfis configuráveis (**Via Pedido / Entregador** e **Via Cozinha**), seções reordenáveis, toggles dos campos essenciais e prévia térmica ao vivo (Entrega, Retirada e Mesa).
- Reutilizar exatamente o mesmo componente de renderização térmica (`OrderTicketRenderer`) na prévia de `/dashboard/account/fiscal` e na impressão real em `/dashboard/pos/online-orders`.
- Separar as ações de `/dashboard/pos/online-orders` (Kanban Card, Drawer de Detalhes e Tabela) em **dois botões**:
  - **Imprimir Pedido (Notinha):** funciona em qualquer status do pedido, com suporte a imprimir Via Pedido/Entregador, Via Cozinha ou **Ambas (2 vias com quebra de página para corte térmico)**.
  - **Nota Fiscal (NFC-e):** abre o `ReceiptDialog` da `Sale` vinculada ao pedido, com ação direta para emitir NFC-e quando a venda ainda não foi autorizada.
- Atualizar `autoPrintOnAccept` em `/dashboard/pos/online-orders` para imprimir a Notinha conforme o `defaultPrintMode` configurado pela loja.

---

## 2. Arquitetura e Unidades

### 2.1 Estrutura de Arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/api/firestore/platform.ts` | Adicionar `orderTicketConfig?: OrderTicketConfig` ao tipo `Enterprise` e ao payload permitido em `updateEnterpriseSettings`. |
| `src/sections/pos/order-ticket/order-ticket-config.ts` | Tipos (`OrderTicketConfig`, `OrderTicketProfileConfig`, `OrderTicketSectionId`, `OrderTicketPrintMode`), defaults completos para `delivery` e `kitchen`, função pura `resolveOrderTicketConfig(raw)` (merge seguro com fallback) e `reorderMiddleSections(order, index, direction)`. |
| `src/sections/pos/order-ticket/order-ticket-config.test.ts` | Testes unitários para merge/defaults, reordenação segura (preservando `header` no topo e `footer`/`qr` no fim) e contagem de campos ativos por seção. |
| `src/sections/pos/order-ticket/order-ticket-sample-orders.ts` | Pedidos de exemplo realistas (`Entrega`, `Retirada`, `Mesa`) usados exclusivamente na prévia ao vivo em `/dashboard/account/fiscal`. |
| `src/sections/pos/order-ticket/order-ticket-renderer.tsx` | Componente puro de renderização térmica 80mm/58mm. Recebe `order`, `enterprise`, `config`, `profile` (`'delivery' \| 'kitchen'`) e renderiza as seções na ordem configurada com visual térmico de alto contraste (tarjas pretas invertidas, divisores tracejados, complementos indentados, observações destacadas, QR opcional). |
| `src/sections/pos/order-ticket/order-ticket-print-dialog.tsx` | Modal de impressão da Notinha em `/dashboard/pos/online-orders`. Permite alternar entre `both` (Pedido + Cozinha), `delivery` e `kitchen`, acionar `window.print()`, usar atalhos (`Enter` / `P` / `Esc`) e suportar `autoPrint`. |
| `src/sections/account/order-ticket-config-card.tsx` | Card colapsável **Notinha (Cupom Não Fiscal)** montado dentro de `/dashboard/account/fiscal`. Coluna esquerda: configurações globais + abas de perfil + acordeões de seções reordenáveis + salvar/restaurar padrão. Coluna direita: abas `Entrega` / `Retirada` / `Mesa` + prévia ao vivo via `OrderTicketRenderer` + botão "Imprimir teste". |
| `src/sections/account/account-fiscal-form.tsx` | Renderiza `<OrderTicketConfigCard />` abaixo das configurações fiscais / taxas. |
| `src/sections/pos/receipt-dialog.tsx` | Adicionar props opcionais `onIssueNfce?: () => Promise<void>` e `issuingNfce?: boolean` para exibir o botão **Emitir NFC-e** diretamente no cabeçalho do modal quando a venda estiver concluída e ainda sem NFC-e autorizada. |
| `src/sections/pos/online-order-kanban/online-order-kanban-card.tsx` | Exibir 2 botões: **Imprimir Pedido** (`onPrintOrder`) e **Nota Fiscal** (`onOpenFiscalNote`). |
| `src/sections/pos/online-order-kanban/online-order-kanban-column.tsx` e `online-order-kanban-board.tsx` | Repassar `onPrintOrder` e `onOpenFiscalNote` até os cards. |
| `src/sections/pos/online-order-kanban/online-order-details-drawer.tsx` | Exibir os 2 botões explícitos (**Imprimir Pedido** e **Nota Fiscal**) na barra de ações do drawer. |
| `src/sections/pos/online-order-table-row.tsx` | Exibir os 2 botões de ação (**Imprimir Pedido** e **Nota Fiscal**) na linha da tabela. |
| `src/sections/pos/view/online-order-list-view.tsx` | Conectar `OrderTicketPrintDialog` (via `onPrintOrder` e `autoPrintOnAccept`) e `ReceiptDialog` com `onIssueNfce` (via `onOpenFiscalNote`). |
| `src/locales/langs/{pt,en,es}/common.json` | Chaves i18n para o card Notinha, modal de impressão e botões de `/dashboard/pos/online-orders`. |

---

## 3. Modelo de Dados (`OrderTicketConfig`)

Persistido diretamente em `enterprises/{enterpriseId}` no campo opcional `orderTicketConfig` (sem nova coleção e aproveitando regras de leitura/escrita existentes de `enterprises/{enterpriseId}` e offline-first do Firestore).

```ts
export type OrderTicketPaperWidth = '80mm' | '58mm';
export type OrderTicketPrintMode = 'both' | 'delivery' | 'kitchen';
export type OrderTicketProfileKey = 'delivery' | 'kitchen';

export type OrderTicketSectionId =
  | 'header'
  | 'customer'
  | 'fulfillment'
  | 'items'
  | 'totals'
  | 'payment'
  | 'footer'
  | 'qr';

export type OrderTicketSectionsConfig = {
  header: {
    enabled: boolean;
    showNonFiscalBanner: boolean;
    showStoreName: boolean;
    showOrderTypeBadge: boolean;
    showCodeBadge: boolean;
    showCreatedAt: boolean;
    showWaiterInfo: boolean;
  };
  customer: {
    enabled: boolean;
    showName: boolean;
    showPhone: boolean;
  };
  fulfillment: {
    enabled: boolean;
    showType: boolean;
    showAddress: boolean;
    showEstimate: boolean;
    showTableNumber: boolean;
  };
  items: {
    enabled: boolean;
    showComplements: boolean;
    showUnitPrices: boolean;
    showItemNotes: boolean;
    showItemCount: boolean;
    showOrderNotes: boolean;
  };
  totals: {
    enabled: boolean;
    showSubtotal: boolean;
    showDeliveryFee: boolean;
    showTotal: boolean;
  };
  payment: {
    enabled: boolean;
    showMethod: boolean;
    showPaymentStatusBanner: boolean;
    showChangeFor: boolean;
  };
  footer: {
    enabled: boolean;
    customMessage: string;
    showPrintedAt: boolean;
    showWhatsappPromo: boolean;
    whatsappPromoText: string;
  };
  qr: {
    enabled: boolean;
    qrMode: 'tracking' | 'maps';
  };
};

export type OrderTicketProfileConfig = {
  sectionOrder: OrderTicketSectionId[];
  sections: OrderTicketSectionsConfig;
};

export type OrderTicketConfig = {
  paperWidth: OrderTicketPaperWidth;
  defaultPrintMode: OrderTicketPrintMode;
  fontWeight: 'normal' | 'bold';
  highlightInverted: boolean;
  profiles: {
    delivery: OrderTicketProfileConfig;
    kitchen: OrderTicketProfileConfig;
  };
};
```

### Defaults dos Perfis

- **Ordem padrão (`DEFAULT_SECTION_ORDER`):** `['header', 'customer', 'fulfillment', 'items', 'totals', 'payment', 'footer', 'qr']`.
- **Reordenação:** `header` permanece fixo na posição `0`; `footer` e `qr` permanecem fixos no final; os blocos centrais (`customer`, `fulfillment`, `items`, `totals`, `payment`) são livremente reordenáveis com setas ↑/↓.
- **Perfil `delivery` (Via Pedido / Entregador):**
  - `header`, `customer`, `fulfillment`, `items`, `totals`, `payment`, `footer` ativados (`enabled: true`).
  - `qr` desativado por padrão (`enabled: false`, `qrMode: 'tracking'`), podendo ser ligado com 1 clique.
  - `items.showUnitPrices: true`, `payment.showPaymentStatusBanner: true`.
- **Perfil `kitchen` (Via Cozinha):**
  - `header` (`enabled: true`, exibe faixa `VIA COZINHA` + modalidade + código grande), `customer` (`enabled: true`, `showName: true`, `showPhone: false`), `fulfillment` (`enabled: true`, `showType: true`, `showAddress: false`, `showEstimate: true`, `showTableNumber: true`), `items` (`enabled: true`, `showComplements: true`, `showUnitPrices: false`, `showItemNotes: true`, `showItemCount: true`, `showOrderNotes: true`).
  - `totals`, `payment`, `footer` e `qr` desativados por padrão (`enabled: false`), mas configuráveis se a loja desejar exibir algum deles.

---

## 4. Comportamento Visual do `OrderTicketRenderer`

O `OrderTicketRenderer` replica a clareza de leitura de cupons térmicos 80mm/58mm:

- **Largura:** `302px` (`80mm`) ou `220px` (`58mm`), fundo branco, texto preto puro (`#000`), tipografia monoespaçada/condensada com opção `bold`.
- **Cabeçalho:**
  - Faixa superior discreta `"CUPOM NÃO FISCAL"` (ou `"VIA COZINHA — NÃO FISCAL"` no perfil `kitchen`).
  - Nome da loja centralizado.
  - Modalidade em caixa alta (`ENTREGA`, `RETIRADA` ou `MESA 7` quando `deliveryType === 'table'`).
  - Código do pedido em bloco preto invertido (`#000` fundo, `#fff` texto grande) quando `highlightInverted` estiver ligado (ou com borda grossa quando desligado).
  - Linha `Criado em:` com data/hora formatada; em pedidos de mesa com garçom, mostra `Lançado por: <waiterName>`.
- **Cliente:** nome em destaque (`Cliente: ...`) e telefone formatado.
- **Entrega ou Retirada:** tipo (`Entrega feita pelo restaurante` / `RETIRADA NO LOCAL` / `MESA X`), endereço completo (quando `delivery`) e previsão baseada em `enterprise.onlineStore.estimatedMinutes` ou `order.scheduledFor`.
- **Itens:**
  - Cabeçalho `Qt. Descrição` e `Valor` (quando `showUnitPrices` ativo).
  - Cada item com quantidade (`2x`), nome em negrito e valor alinhado à direita (se `showUnitPrices`).
  - Complementos (`item.complements`) indentados abaixo do item com quantidade e preço adicional (se `showUnitPrices`).
  - Observação do item (`item.notes`) em tarja preta invertida (`Obs.: ...`).
  - Linha `Quantidade de itens` (soma das quantidades).
  - Observação geral do pedido (`order.notes`) com cabeçalho invertido `OBSERVAÇÕES DO PEDIDO`.
- **Valores:** `Total dos itens (=)`, `Valor da entrega (+)` (quando > 0) e `TOTAL (=)` em destaque.
- **Pagamento:**
  - Forma de pagamento (`PIX`, `Dinheiro`, `Cartão de Crédito`, `Cartão de Débito`).
  - Tarja invertida de cobrança derivada de `order.deliveryType`, `order.paymentChannel` e `order.paymentStatus`:
    - `deliveryType === 'table'` → `COBRAR NA COMANDA`
    - `paymentChannel === 'online' && paymentStatus === 'confirmed'` → `PAGO ONLINE` + subtítulo `(NÃO cobrar na entrega)`
    - `paymentChannel === 'online' && paymentStatus === 'awaiting_confirmation'` → `PIX ONLINE — AGUARDANDO CONFIRMAÇÃO`
    - Caso contrário (`on_delivery`) → `COBRAR NA ENTREGA` (ou `COBRAR NA RETIRADA` se `pickup`) + valor `Cobrar: R$ XX,XX`.
- **Rodapé & QR Code:**
  - Mensagem personalizada da loja (fallback para `enterprise.receiptFooterMessage`), texto de divulgação WhatsApp (opcional) e `Impresso em: DD/MM/AAAA HH:mm:ss`.
  - QR Code (`QRCodeSVG`): modo `'tracking'` aponta para `${window.location.origin}/p/${slug}/pedido/${order.id}`; modo `'maps'` aponta para `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.customerAddress)}` (só renderizado em `delivery` com endereço preenchido).

---

## 5. Fluxos de Impressão e Interação

### 5.1 Card "Notinha" em `/dashboard/account/fiscal`

- Permissão de edição segue `canEdit` existente (`platformAdmin || role === 'admin' || role === 'gestor'`).
- Alterações no editor atualizam o estado local em tempo real e refletem imediatamente na prévia à direita.
- Botão **Restaurar padrão** restaura apenas o perfil ativo (`delivery` ou `kitchen`) aos defaults de fábrica, exigindo salvar para persistir.
- Botão **Imprimir teste** imprime o pedido de exemplo atualmente selecionado na prévia usando `@media print`.
- Botão **Salvar Notinha** chama `updateEnterpriseSettings(enterpriseId, { orderTicketConfig })` e exibe `toast.success` / `toast.error`.

### 5.2 Dois Botões em `/dashboard/pos/online-orders`

1. **Botão "Imprimir Pedido" (Notinha):**
   - Presente no **Kanban Card**, **Drawer de Detalhes** e **Linha da Tabela**.
   - Sempre habilitado (inclusive em pedidos `pending`).
   - Abre `OrderTicketPrintDialog` com o `OnlineOrder` selecionado e o `defaultPrintMode` da empresa.
   - No modo `both`, imprime as duas vias no mesmo `window.print()` separadas por `<Box sx={{ '@media print': { breakAfter: 'page', pageBreakAfter: 'always' } }} />`.
   - `autoPrintOnAccept`: ao aceitar um pedido com impressão automática ativada, abre `OrderTicketPrintDialog` com `autoPrint={true}` usando o pedido aceito.

2. **Botão "Nota Fiscal" (NFC-e):**
   - Presente no **Kanban Card**, **Drawer de Detalhes** e **Linha da Tabela**.
   - Habilitado quando `Boolean(order.saleId)`. Em pedidos sem `saleId`, fica desabilitado com tooltip explicativo.
   - Ao clicar, busca a `Sale` via `getSale(enterpriseId, order.saleId)` e abre `ReceiptDialog`.
   - Dentro do `ReceiptDialog`, se `sale.status === 'completed'` e `sale.nfceStatus !== 'authorized'` e `sale.nfceStatus !== 'cancelled'`, exibe o botão **Emitir NFC-e**. Ao clicar, executa o fluxo já existente (`simulateSefazAuthorization` se `fiscalIssuerProvider === 'sefaz-simulator'`, ou `issueSaleNfceCf` para provedores reais), recarrega a `Sale` e atualiza o comprovante no próprio modal para DANFE NFC-e pronto para impressão.

---

## 6. Tratamento de Erros e Edge Cases

- **Empresa sem `orderTicketConfig` salvo:** `resolveOrderTicketConfig(enterprise?.orderTicketConfig)` retorna defaults completos sem erro e sem exigir migração manual.
- **Pedido sem telefone ou endereço (ex.: mesa/retirada):** seções omitem linhas vazias automaticamente para não imprimir linhas em branco.
- **QR Code em modo `maps` para pedido de retirada/mesa:** não renderiza QR vazio; omite o bloco QR naquela impressão.
- **Falha ao buscar `Sale` ou emitir NFC-e:** exibe `toast.error(getFirebaseErrorMessage(err, ...))` mantendo o modal responsivo.
- **Impressão simultânea / CSS `@media print`:** o `OrderTicketPrintDialog` usa um ID dedicado (`#order-ticket-print-area`) e regras `@media print` escopadas somente enquanto o modal está aberto, evitando conflito com `#receipt-print-area` do `ReceiptDialog`.

---

## 7. Estratégia de Testes e Verificação

1. **Testes unitários (`src/sections/pos/order-ticket/order-ticket-config.test.ts`):**
   - `resolveOrderTicketConfig(undefined)` retorna defaults válidos para `delivery` e `kitchen`.
   - `resolveOrderTicketConfig(partial)` faz merge profundo sem perder campos novos.
   - `reorderMiddleSections` move seções centrais para cima/baixo respeitando limites (`header` fixo no início, `footer`/`qr` fixos no fim).
   - Helper de contagem de campos ativos por seção retorna contagens exatas.
2. **Qualidade obrigatória:**
   - `./node_modules/.bin/eslint --fix <arquivos>`
   - `./node_modules/.bin/eslint --max-warnings=0 <arquivos>`
   - `./node_modules/.bin/tsc --noEmit`
   - Rodar suíte de testes unitários da nova pasta.
3. **Verificação visual / smoke:**
   - Validar em `/dashboard/account/fiscal` a edição dos 2 perfis e a prévia ao vivo em `Entrega`, `Retirada` e `Mesa`.
   - Validar em `/dashboard/pos/online-orders` os 2 botões (**Imprimir Pedido** e **Nota Fiscal**) no Kanban, Drawer e Tabela.
