# WhatsApp Auto-resposta & Agente IA por Tenant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add deterministic online-catalog auto-reply and a configurable per-tenant AI assistant (personality, order rules, human handoff, live chat simulator) to `/dashboard/account/whatsapp` backed by a Firebase Cloud Functions v2 Evolution API inbound webhook (`whatsappInboundWebhook`) supporting Gemini and OpenAI.

**Architecture:** Extend `enterprises/{enterpriseId}/integrations/whatsapp` with `autoReply` and `aiAssistant` configs. Add `functions/whatsapp/ai-provider.js` (native `fetch` client for Gemini/OpenAI) and `functions/whatsapp/ai-assistant.js` (pure prompt builder, store-open calculator, catalog context loader, webhook filter, handoff detector). Expose `whatsappInboundWebhook` (`onRequest`) in `functions/index.js` and `simulateWhatsappAssistant` / `enableWhatsappAttendanceWebhook` via `erpActions`. Build modular UI cards (`whatsapp-autoreply-card.tsx` and `whatsapp-ai-assistant-card.tsx`) inside `account-whatsapp-view.tsx`.

**Tech Stack:** Firebase Cloud Functions v2 (Node 22 CommonJS, native `fetch`, `node:test`), Firestore Admin SDK, Evolution API v2, React 18, TypeScript (strict), MUI 5, i18next (`pt`, `en`, `es`).

## Global Constraints

- Never expose `AI_API_KEY` to the frontend; keep it strictly in `functions/.env`.
- Zero new npm dependencies in `functions/package.json` (use Node 22 native `fetch`).
- Strict anti-loop guards in webhook: ignore `fromMe === true`, `@g.us` groups, `status@broadcast`, empty messages, and deduplicate by `messageId`.
- Follow `perfectionist/sort-imports`, `perfectionist/sort-named-imports`, and `@typescript-eslint/consistent-type-imports` on all `.ts`/`.tsx` files.
- After every `.ts`/`.tsx` task, run `eslint --fix`, `eslint --max-warnings=0`, and `tsc --noEmit`.
- Add i18n keys in `pt`, `en`, and `es` `common.json`.

---

### Task 1: Pure AI Assistant Domain Logic + Unit Tests (`functions/whatsapp/ai-assistant.js` & `ai-provider.js`)

**Files:**
- Create: `functions/whatsapp/ai-provider.js`
- Create: `functions/whatsapp/ai-assistant.js`
- Create: `functions/whatsapp/ai-assistant.test.cjs`
- Modify: `functions/.env.example`

**Interfaces:**
- Produces in `ai-provider.js`:
  - `generateLlmCompletion({ systemPrompt, messages, temperature?, maxTokens?, timeoutMs? }): Promise<{ text: string; provider: string; model: string }>`
  - `isAiProviderConfigured(): boolean`
- Produces in `ai-assistant.js`:
  - `DEFAULT_AUTO_REPLY`, `DEFAULT_AI_ASSISTANT`
  - `normalizeAutoReplyConfig(raw)`, `normalizeAiAssistantConfig(raw)`
  - `extractInboundMessage(payload)`
  - `shouldSendAutoReply(lastAutoReplyAt, cooldownHours, nowMs?)`
  - `evaluateStoreOpenStatus(openingHours, nowDate?)`
  - `detectHumanHandoff(messageText, mode, previousInsistenceCount?)`
  - `buildSystemPrompt(storeContext, aiConfig)`
  - `buildDeterministicFallbackReply(storeContext, autoReplyConfig, userMessage)`
  - `renderAutoReplyMessage(autoReplyConfig, storeContext)`

- [ ] **Step 1: Write failing unit tests in `functions/whatsapp/ai-assistant.test.cjs`**

Cover:
1. `extractInboundMessage` ignores `fromMe: true`, `@g.us` groups, `status@broadcast`, and extracts text + phone + instanceName from valid `MESSAGES_UPSERT` payload.
2. `shouldSendAutoReply` returns `true` when never sent or past cooldown, and `false` inside cooldown window.
3. `evaluateStoreOpenStatus` correctly identifies open vs closed based on `openingHours` and returns next opening label.
4. `detectHumanHandoff` respects `'never'`, `'on_request'`, and `'on_insistence'` modes.
5. `buildSystemPrompt` reflects `responseStyle`, `tone`, `emojiUsage`, `customInstructions`, store open status, catalog link, and product list.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test functions/whatsapp/ai-assistant.test.cjs`
Expected: FAIL (module not found).

- [ ] **Step 3: Implement `functions/whatsapp/ai-provider.js`, `functions/whatsapp/ai-assistant.js`, and update `functions/.env.example`**

- [ ] **Step 4: Run unit tests**

Run: `node --test functions/whatsapp/ai-assistant.test.cjs`
Expected: All tests PASS.

- [ ] **Step 5: Commit**

```bash
git add functions/whatsapp/ai-provider.js functions/whatsapp/ai-assistant.js functions/whatsapp/ai-assistant.test.cjs functions/.env.example
git commit -m "feat(functions): add WhatsApp AI provider, prompt builder, webhook parser and unit tests"
```

---

### Task 2: Cloud Functions Wiring (`whatsapp-service.js` & `functions/index.js`)

**Files:**
- Modify: `functions/whatsapp/whatsapp-service.js`
- Modify: `functions/index.js`

**Interfaces:**
- Consumes: `ai-provider.js` and `ai-assistant.js` from Task 1.
- Produces in `whatsapp-service.js`:
  - `getEnterpriseWhatsappStatus` returns `autoReply`, `aiAssistant`, `inboundWebhookUrl`, `storeSlug`, `storeName`.
  - `saveEnterpriseWhatsappSettings` persists `autoReply` and `aiAssistant` and indexes `whatsappInstances/{instanceName}`.
  - `handlers.simulateWhatsappAssistant` callable via `erpActions`.
  - `handlers.enableWhatsappAttendanceWebhook` callable via `erpActions` (configures Evolution API webhook to `whatsappInboundWebhook` with `MESSAGES_UPSERT`).
  - `handleEvolutionInboundWebhook(req, res)` exported and registered as `exports.whatsappInboundWebhook = onRequest(...)` in `functions/index.js`.

- [ ] **Step 1: Extend `functions/whatsapp/whatsapp-service.js`**

- Add `loadStoreContext(db, enterpriseId)` with 60s in-memory cache reading `enterprises/{enterpriseId}` and up to 40 active products from `enterprises/{enterpriseId}/products`.
- Extend `getEnterpriseWhatsappStatus` and `saveEnterpriseWhatsappSettings` with `autoReply` and `aiAssistant` + `whatsappInstances/{instanceName}` index write.
- Implement `simulateWhatsappAssistant` handler (uses `draftAiAssistant` and `draftAutoReply` from payload so users can test before saving; gracefully falls back to `buildDeterministicFallbackReply` if `AI_API_KEY` is not configured).
- Implement `enableWhatsappAttendanceWebhook` handler.
- Implement `handleEvolutionInboundWebhook(req, res)` with full anti-loop, deduplication, `pausedUntil` handoff check, AI path + auto-reply fallback, and `whatsappLogs` recording.

- [ ] **Step 2: Export `whatsappInboundWebhook` in `functions/index.js`**

- [ ] **Step 3: Syntax & test check**

Run: `node -c functions/index.js && node -c functions/whatsapp/whatsapp-service.js && node --test functions/whatsapp/ai-assistant.test.cjs`
Expected: Exit code 0, all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add functions/whatsapp/whatsapp-service.js functions/index.js
git commit -m "feat(functions): add whatsappInboundWebhook, AI simulator and attendance settings persistence"
```

---

### Task 3: Frontend API Client (`src/api/firestore/whatsapp.ts`)

**Files:**
- Modify: `src/api/firestore/whatsapp.ts`

**Interfaces:**
- Produces:
  - `WhatsappAutoReplyConfig`, `WhatsappAiAssistantConfig`, `WhatsappSimulationMessage`, `SimulateWhatsappAssistantResponse`
  - `DEFAULT_WHATSAPP_AUTO_REPLY`, `DEFAULT_WHATSAPP_AI_ASSISTANT`
  - `simulateWhatsappAssistantCf(payload)`
  - `enableWhatsappAttendanceWebhookCf(enterpriseId)`
  - Updated `saveEnterpriseWhatsappSettingsCf` accepting `autoReply` and `aiAssistant`.

- [ ] **Step 1: Update `src/api/firestore/whatsapp.ts`**

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/api/firestore/whatsapp.ts
./node_modules/.bin/eslint --max-warnings=0 src/api/firestore/whatsapp.ts
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/api/firestore/whatsapp.ts
git commit -m "feat(whatsapp-api): add auto-reply, AI assistant types and simulator callables"
```

---

### Task 4: Auto-resposta Card (`src/sections/account/whatsapp-autoreply-card.tsx`)

**Files:**
- Create: `src/sections/account/whatsapp-autoreply-card.tsx`

**Interfaces:**
- Consumes: `WhatsappAutoReplyConfig`, `DEFAULT_WHATSAPP_AUTO_REPLY`.
- Produces: `export function WhatsappAutoReplyCard(props: { value: WhatsappAutoReplyConfig; onChange: (next: WhatsappAutoReplyConfig) => void; onSave: () => Promise<void>; saving: boolean; canEdit: boolean; storeSlug?: string; inboundWebhookUrl?: string; onEnableInboundWebhook: () => Promise<void>; enablingWebhook: boolean }): JSX.Element`

- [ ] **Step 1: Create `src/sections/account/whatsapp-autoreply-card.tsx`**

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/account/whatsapp-autoreply-card.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/account/whatsapp-autoreply-card.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/account/whatsapp-autoreply-card.tsx
git commit -m "feat(account-whatsapp): add online catalog auto-reply configuration card"
```

---

### Task 5: Atendente IA + Live Chat Simulator Card (`src/sections/account/whatsapp-ai-assistant-card.tsx`)

**Files:**
- Create: `src/sections/account/whatsapp-ai-assistant-card.tsx`

**Interfaces:**
- Consumes: `WhatsappAiAssistantConfig`, `WhatsappAutoReplyConfig`, `WhatsappSimulationMessage`, `simulateWhatsappAssistantCf`.
- Produces: `export function WhatsappAiAssistantCard(props: { enterpriseId?: string; storeName?: string; value: WhatsappAiAssistantConfig; autoReplyDraft: WhatsappAutoReplyConfig; onChange: (next: WhatsappAiAssistantConfig) => void; onSave: () => Promise<void>; saving: boolean; canEdit: boolean }): JSX.Element`

- [ ] **Step 1: Create `src/sections/account/whatsapp-ai-assistant-card.tsx`**

Two-column layout (`lg: 'minmax(0, 1fr) 360px'`):
- Left column: master AI switch, assistant name, **Personalidade** (`responseStyle`, `tone`, `emojiUsage`, `useAdvancedPrompt` + `customInstructions`), **Pedidos e Atendimento** (`orderAction`, `humanHandoffMode`, `handoffPauseMinutes`, `catalogLinkMode`, `fixedOpeningMessage`), and Save button.
- Right column: live chat simulator card (store header + `Nova conversa` button, scrollable chat bubbles with timestamp and `Boa resposta` / `Pode melhorar` feedback pills, quick prompt chips `"O que vocês recomendam?"`, `"Quero pedir pra entrega"`, `"Qual o horário de funcionamento?"`, and message composer calling `simulateWhatsappAssistantCf`).

- [ ] **Step 2: Run ESLint and TypeScript**

Run:
```bash
./node_modules/.bin/eslint --fix src/sections/account/whatsapp-ai-assistant-card.tsx
./node_modules/.bin/eslint --max-warnings=0 src/sections/account/whatsapp-ai-assistant-card.tsx
./node_modules/.bin/tsc --noEmit
```
Expected: 0 warnings, 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/sections/account/whatsapp-ai-assistant-card.tsx
git commit -m "feat(account-whatsapp): add AI assistant personality/rules card and live chat simulator"
```

---

### Task 6: Wire into `/dashboard/account/whatsapp` + i18n (`pt`, `en`, `es`)

**Files:**
- Modify: `src/sections/account/account-whatsapp-view.tsx`
- Modify: `src/locales/langs/pt/common.json`
- Modify: `src/locales/langs/en/common.json`
- Modify: `src/locales/langs/es/common.json`

- [ ] **Step 1: Integrate `WhatsappAutoReplyCard` and `WhatsappAiAssistantCard` into `account-whatsapp-view.tsx`**

- Hydrate `autoReply`, `aiAssistant`, `storeName`, `storeSlug`, and `inboundWebhookUrl` from `getEnterpriseWhatsappStatusCf`.
- Persist `autoReply` and `aiAssistant` in `handleSaveSettings`.
- Add `handleEnableInboundWebhook` calling `enableWhatsappAttendanceWebhookCf`.

- [ ] **Step 2: Add i18n keys to `pt`, `en`, `es` `common.json`**

- [ ] **Step 3: Full verification gate**

Run:
```bash
node --test functions/whatsapp/ai-assistant.test.cjs
./node_modules/.bin/eslint --fix src/sections/account/account-whatsapp-view.tsx src/sections/account/whatsapp-autoreply-card.tsx src/sections/account/whatsapp-ai-assistant-card.tsx src/api/firestore/whatsapp.ts
./node_modules/.bin/eslint --max-warnings=0 src/sections/account/account-whatsapp-view.tsx src/sections/account/whatsapp-autoreply-card.tsx src/sections/account/whatsapp-ai-assistant-card.tsx src/api/firestore/whatsapp.ts
./node_modules/.bin/tsc --noEmit
yarn check:amplify --skip-build
```
Expected: All tests PASS, 0 ESLint warnings/errors, 0 TypeScript errors, Amplify gate OK.

- [ ] **Step 4: Commit**

```bash
git add src/sections/account/account-whatsapp-view.tsx src/locales/langs/pt/common.json src/locales/langs/en/common.json src/locales/langs/es/common.json
git commit -m "feat(account-whatsapp): integrate auto-reply and AI assistant cards with i18n"
```
