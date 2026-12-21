# Design Spec — WhatsApp Auto-resposta + Agente IA Padrão por Tenant

**Data:** 2026-12-19
**Subsistema:** 2 de 2 (complementa Subsistema 1 — Notinha e Impressão em `/dashboard/pos/online-orders`)
**Escopo:** Auto-resposta determinística com link do cardápio online, Atendente IA padrão configurável por tenant em `/dashboard/account/whatsapp` (Personalidade, Regras de Pedido e Simulador de Conversa ao vivo), webhook HTTP receptor da Evolution API (`whatsappInboundWebhook`) e motor de LLM configurável (`gemini` / `openai`) em Cloud Functions v2.

---

## 1. Problema e Objetivos

Hoje `/dashboard/account/whatsapp` envia apenas notificações ativas de status de pedido (recebido, aceito, preparo, entrega, finalizado, recusado) e comprovante de venda. Quando um cliente envia uma mensagem espontânea para o WhatsApp da loja (ex.: *"Oi, quero fazer um pedido"* ou *"O que vocês recomendam?"*), o sistema não responde automaticamente.

### Objetivos

1. **Auto-resposta com Cardápio Online (custo zero de LLM):** quando ativada, responde automaticamente ao primeiro contato do cliente dentro de um intervalo (`cooldownHours`) informando o link do cardápio online (`/p/:slug`).
2. **Atendente IA Padrão por Tenant:** cada empresa pode ativar com 1 clique um atendente IA pronto, sem precisar configurar chaves próprias de OpenAI/Gemini. A IA conhece automaticamente o catálogo real de produtos da loja, preços, horários de funcionamento (aberta/fechada), taxa de entrega, formas de pagamento e link do cardápio.
3. **Personalização de Personalidade & Regras:** estilo de resposta, tom, uso de emojis, instruções avançadas opcionais, regras de envio do link do cardápio, mensagem fixa de abertura e transferência para humano (pausa a IA por X minutos e alerta o responsável).
4. **Simulador de Conversa ao Vivo:** painel lateral em `/dashboard/account/whatsapp` permitindo testar a IA com o catálogo e configurações (inclusive rascunho ainda não salvo) antes de colocar em produção.

---

## 2. Arquitetura e Unidades

### 2.1 Backend (`functions/`)

| Arquivo | Responsabilidade |
|---|---|
| `functions/whatsapp/ai-provider.js` | Cliente REST leve (Node 22 `fetch` nativo) suportando `AI_PROVIDER=gemini` (default `gemini-2.5-flash`) e `AI_PROVIDER=openai` (default `gpt-4o-mini`) com `AI_API_KEY`, timeout de 15s e tratamento de erros. |
| `functions/whatsapp/ai-assistant.js` | Normalização de defaults (`DEFAULT_AUTO_REPLY`, `DEFAULT_AI_ASSISTANT`), verificação de loja aberta/fechada via `openingHours`, carregamento com cache curto (60s) do contexto da loja + top 40 produtos ativos, `buildSystemPrompt`, `detectHumanHandoff`, `shouldSendAutoReply`, `extractInboundMessage` (filtra `fromMe`, grupos `@g.us`, status, vazios) e `generateAssistantReply`. |
| `functions/whatsapp/ai-assistant.test.cjs` | Testes unitários (`node:test`) cobrindo extração/filtro de webhook, cooldown da auto-resposta, cálculo de loja aberta/fechada, montagem de prompt e detecção de handoff humano. |
| `functions/whatsapp/whatsapp-service.js` | Persistir `autoReply` e `aiAssistant` em `enterprises/{enterpriseId}/integrations/whatsapp`, manter índice `whatsappInstances/{instanceName} -> { enterpriseId }` para lookup O(1) no webhook, expor `simulateWhatsappAssistant` e `configureInboundAttendanceWebhook` em `handlers`, e exportar `handleEvolutionInboundWebhook(req, res)`. |
| `functions/index.js` | Exportar `exports.whatsappInboundWebhook = onRequest({ maxInstances: 4, memory: '256MiB', timeoutSeconds: 30 }, whatsappService.handleEvolutionInboundWebhook)`. |
| `functions/.env.example` | Documentar `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `WHATSAPP_INBOUND_WEBHOOK_URL` e `PUBLIC_STOREFRONT_BASE_URL`. |

### 2.2 Frontend (`src/`)

| Arquivo | Responsabilidade |
|---|---|
| `src/api/firestore/whatsapp.ts` | Tipos `WhatsappAutoReplyConfig`, `WhatsappAiAssistantConfig`, `WhatsappSimulationMessage`, `SimulateWhatsappAssistantResponse`; estender `EnterpriseWhatsappStatusResponse` e `saveEnterpriseWhatsappSettingsCf`; adicionar `simulateWhatsappAssistantCf` e `enableWhatsappAttendanceWebhookCf`. |
| `src/sections/account/whatsapp-autoreply-card.tsx` | Card colapsável **Auto-resposta (Cardápio Online)** com switch, cooldown, modo loja fechada, editor de mensagem com variáveis (`{{loja}}`, `{{link}}`, `{{horario}}`), botão restaurar padrão e botão 1-clique para configurar o webhook automático na Evolution API. |
| `src/sections/account/whatsapp-ai-assistant-card.tsx` | Card colapsável **Atendente IA da Loja** em 2 colunas: esquerda com **Personalidade** e **Pedidos/Atendimento** + botão salvar; direita com **Simulador de Conversa ao Vivo** (chips de teste rápido, bolhas de chat, botão Nova conversa, avaliação visual `Boa resposta` / `Pode melhorar`). |
| `src/sections/account/account-whatsapp-view.tsx` | Carregar e passar `autoReply`, `aiAssistant`, `storeSlug` e `storeName` para os dois novos cards, mantendo intactos os cards existentes de Conexão, Webhook, Eventos, Templates e Logs. |
| `src/locales/langs/{pt,en,es}/common.json` | Chaves i18n para Auto-resposta, Atendente IA e Simulador. |

---

## 3. Modelo de Dados

Salvo no documento existente `enterprises/{enterpriseId}/integrations/whatsapp`:

```ts
export type WhatsappAutoReplyConfig = {
  enabled: boolean;
  cooldownHours: number; // 1 | 6 | 12 | 24
  onlyWhenStoreClosed: boolean;
  messageTemplate: string;
};

export type WhatsappAiResponseStyle = 'direct' | 'detailed';
export type WhatsappAiTone = 'friendly' | 'professional' | 'casual';
export type WhatsappAiEmojiUsage = 'none' | 'moderate' | 'high';
export type WhatsappAiOrderAction = 'send_catalog_link' | 'guide_then_link';
export type WhatsappAiHumanHandoff = 'never' | 'on_request' | 'on_insistence';
export type WhatsappAiCatalogLinkMode = 'first_and_on_request' | 'on_request_only';

export type WhatsappAiAssistantConfig = {
  enabled: boolean;
  assistantName: string;
  responseStyle: WhatsappAiResponseStyle;
  tone: WhatsappAiTone;
  emojiUsage: WhatsappAiEmojiUsage;
  useAdvancedPrompt: boolean;
  customInstructions: string;
  orderAction: WhatsappAiOrderAction;
  humanHandoffMode: WhatsappAiHumanHandoff;
  handoffPauseMinutes: number;
  catalogLinkMode: WhatsappAiCatalogLinkMode;
  fixedOpeningMessage: string;
};
```

### Sessões de Conversa (`enterprises/{enterpriseId}/whatsappSessions/{phone}`)

Documento operacional (acessado apenas via Admin SDK nas Cloud Functions):
```json
{
  "phone": "5511999990000",
  "lastMessageId": "BAE5...",
  "lastAutoReplyAt": "2026-12-19T18:00:00.000Z",
  "pausedUntil": null,
  "insistenceCount": 0,
  "messages": [
    { "role": "user", "content": "O que vocês recomendam?", "at": "..." },
    { "role": "assistant", "content": "...", "at": "..." }
  ],
  "updatedAt": "2026-12-19T18:01:00.000Z"
}
```
- Mantém no máximo as **últimas 6 mensagens**; descarta histórico com mais de **4 horas** de inatividade.

---

## 4. Fluxo do Webhook (`whatsappInboundWebhook`)

1. Recebe `POST` da Evolution API. Responde `200 { ok: true }` rapidamente para eventos que não sejam `MESSAGES_UPSERT` (ou `messages.upsert`).
2. `extractInboundMessage(body)`:
   - Rejeita `key.fromMe === true` (evita loop infinito).
   - Rejeita `remoteJid` terminando com `@g.us` (grupos) ou `status@broadcast`.
   - Extrai texto de `message.conversation`, `message.extendedTextMessage.text`, `message.imageMessage.caption` ou `message.buttonsResponseMessage.selectedDisplayText`.
   - Extrai `instanceName`, `messageId`, `phone` e `pushName`.
3. Resolve `enterpriseId` via `whatsappInstances/{instanceName}` (com fallback de busca única na coleção se ainda não indexado).
4. Carrega `enterprises/{enterpriseId}/integrations/whatsapp`. Se `!enabled`, retorna `200 { skipped: 'disabled' }`.
5. Deduplica por `session.lastMessageId === messageId`.
6. Se `session.pausedUntil` estiver no futuro (`Date.now() < Date.parse(pausedUntil)`), retorna `200 { skipped: 'human_handoff_active' }`.
7. **Caminho A — `aiAssistant.enabled === true`:**
   - Verifica `detectHumanHandoff(text, aiAssistant.humanHandoffMode, session.insistenceCount)`. Se disparar handoff: define `pausedUntil = now + handoffPauseMinutes`, envia mensagem educada de transferência ao cliente, notifica `ownerAlertPhone` (se preenchido) e registra log.
   - Caso contrário, carrega `storeContext` (loja + catálogo real) e chama `generateAssistantReply(...)` via `ai-provider.js`.
   - Se o provedor de LLM falhar ou não tiver `AI_API_KEY`, faz fallback seguro para a mensagem de auto-resposta com o link do cardápio (nunca deixa o cliente sem resposta).
   - Envia resposta via `sendEvolutionText`, salva histórico atualizado na sessão e grava log em `whatsappLogs` (`event: 'aiReply'`).
8. **Caminho B — `aiAssistant.enabled === false && autoReply.enabled === true`:**
   - Verifica `onlyWhenStoreClosed` (se ativo e loja aberta → ignora).
   - Verifica `shouldSendAutoReply(session.lastAutoReplyAt, autoReply.cooldownHours)`.
   - Renderiza `messageTemplate` com `{{loja}}`, `{{link}}` e `{{horario}}`, envia via `sendEvolutionText`, atualiza `lastAutoReplyAt` e grava log (`event: 'autoReply'`).

---

## 5. Segurança, Custos e Edge Cases

- **Segurança de API Key:** `AI_API_KEY` vive exclusivamente em `functions/.env` (nunca exposta no bundle Vite).
- **Anti-loop:** bloqueio estrito de `fromMe === true`, grupos e deduplicação por `messageId`.
- **Controle de custo:** histórico limitado a 6 turnos, catálogo truncado em 40 produtos mais relevantes (nome + categoria + preço + descrição curta), `maxOutputTokens: 320`, cache de contexto por 60s.
- **Fallback sem chave em dev:** no Simulador (`simulateWhatsappAssistant`), se `AI_API_KEY` não estiver configurada, retorna resposta simulada determinística usando os produtos reais da loja + flag `simulatedFallback: true` para o usuário visualizar o fluxo imediatamente.
- **Firestore rules:** `whatsappSessions` e `whatsappInstances` são manipuladas exclusivamente via Admin SDK nas Cloud Functions (nenhuma exposição direta ao client).

---

## 6. Estratégia de Testes e Verificação

1. `node --test functions/whatsapp/ai-assistant.test.cjs` — todos os cenários de filtro, cooldown, horário de funcionamento, prompt e handoff.
2. `./node_modules/.bin/eslint --fix <arquivos>` e `./node_modules/.bin/eslint --max-warnings=0 <arquivos>`.
3. `./node_modules/.bin/tsc --noEmit`.
4. `yarn check:amplify --skip-build`.
