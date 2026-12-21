const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_AUTO_REPLY,
  DEFAULT_AI_ASSISTANT,
  buildSystemPrompt,
  detectHumanHandoff,
  shouldSendAutoReply,
  extractInboundMessage,
  renderAutoReplyMessage,
  evaluateStoreOpenStatus,
  normalizeAutoReplyConfig,
  normalizeAiAssistantConfig,
} = require('./ai-assistant');

// ----------------------------------------------------------------------

test('extractInboundMessage ignores fromMe, groups, broadcast and extracts valid text', () => {
  // fromMe = true -> ignored
  assert.equal(
    extractInboundMessage({
      event: 'messages.upsert',
      instance: 'ULTRA_TESTE',
      data: {
        key: { id: 'm1', fromMe: true, remoteJid: '5511999990001@s.whatsapp.net' },
        message: { conversation: 'Oi' },
      },
    }),
    null
  );

  // group message -> ignored
  assert.equal(
    extractInboundMessage({
      event: 'messages.upsert',
      instance: 'ULTRA_TESTE',
      data: {
        key: { id: 'm2', fromMe: false, remoteJid: '120363025@g.us' },
        message: { conversation: 'Oi grupo' },
      },
    }),
    null
  );

  // status broadcast -> ignored
  assert.equal(
    extractInboundMessage({
      event: 'messages.upsert',
      instance: 'ULTRA_TESTE',
      data: {
        key: { id: 'm3', fromMe: false, remoteJid: 'status@broadcast' },
        message: { conversation: 'Status' },
      },
    }),
    null
  );

  // valid customer message
  const valid = extractInboundMessage({
    event: 'MESSAGES_UPSERT',
    instance: 'ULTRA_TESTE',
    data: {
      key: { id: 'm4', fromMe: false, remoteJid: '5511988887777@s.whatsapp.net' },
      pushName: 'Mariana',
      message: { extendedTextMessage: { text: 'Quero fazer um pedido' } },
    },
  });

  assert.deepEqual(valid, {
    instanceName: 'ULTRA_TESTE',
    messageId: 'm4',
    phone: '5511988887777',
    pushName: 'Mariana',
    text: 'Quero fazer um pedido',
  });
});

test('shouldSendAutoReply respects cooldown window', () => {
  const now = Date.parse('2026-12-19T18:00:00.000Z');
  assert.equal(shouldSendAutoReply(null, 6, now), true);
  assert.equal(shouldSendAutoReply('2026-12-19T15:00:00.000Z', 6, now), false);
  assert.equal(shouldSendAutoReply('2026-12-19T11:59:00.000Z', 6, now), true);
});

test('evaluateStoreOpenStatus computes open and closed windows from openingHours', () => {
  const hours = [
    { day: 0, open: '11:00', close: '22:00', closed: false },
    { day: 6, open: '10:00', close: '20:00', closed: false },
  ];

  // Saturday 15:30 local -> open
  const satOpen = new Date(2026, 11, 19, 15, 30, 0);
  const resOpen = evaluateStoreOpenStatus(hours, satOpen);
  assert.equal(resOpen.isOpen, true);

  // Saturday 21:30 local -> closed
  const satClosed = new Date(2026, 11, 19, 21, 30, 0);
  const resClosed = evaluateStoreOpenStatus(hours, satClosed);
  assert.equal(resClosed.isOpen, false);
  assert.ok(resClosed.summary.includes('11:00'));
});

test('detectHumanHandoff honors never, on_request and on_insistence modes', () => {
  assert.equal(detectHumanHandoff('Quero falar com um atendente humano', 'never', 0).shouldHandoff, false);

  assert.equal(
    detectHumanHandoff('Quero falar com um atendente humano', 'on_request', 0).shouldHandoff,
    true
  );

  // First time in on_insistence -> increments count, does not handoff yet
  const first = detectHumanHandoff('Chama um humano por favor', 'on_insistence', 0);
  assert.equal(first.shouldHandoff, false);
  assert.equal(first.nextInsistenceCount, 1);

  // Second time in on_insistence -> hands off
  const second = detectHumanHandoff('Preciso falar com pessoa real', 'on_insistence', 1);
  assert.equal(second.shouldHandoff, true);
});

test('buildSystemPrompt and renderAutoReplyMessage include store context and personality', () => {
  const autoCfg = normalizeAutoReplyConfig({ enabled: true });
  const aiCfg = normalizeAiAssistantConfig({
    enabled: true,
    assistantName: 'Bia',
    responseStyle: 'direct',
    tone: 'friendly',
    emojiUsage: 'moderate',
    useAdvancedPrompt: true,
    customInstructions: 'Sempre ofereça borda recheada nas pizzas.',
  });

  const storeContext = {
    enterpriseId: 'ent-1',
    storeName: 'Açaí da Praça',
    catalogUrl: 'https://loja.exemplo.com/p/acai-da-praca',
    isOpen: true,
    hoursSummary: 'Aberta agora (fecha às 22:00)',
    estimatedMinutes: 35,
    acceptDelivery: true,
    acceptPickup: true,
    defaultDeliveryFee: 7,
    paymentMethods: ['pix', 'cash', 'credit_card'],
    products: [
      { name: 'Açaí Ninho Trufado 500ml', category: 'Açaís', price: 24.9, description: 'Com leite Ninho e creme de avelã' },
    ],
  };

  const rendered = renderAutoReplyMessage(autoCfg, storeContext);
  assert.ok(rendered.includes('Açaí da Praça'));
  assert.ok(rendered.includes('https://loja.exemplo.com/p/acai-da-praca'));

  const prompt = buildSystemPrompt(storeContext, aiCfg);
  assert.ok(prompt.includes('Bia'));
  assert.ok(prompt.includes('Açaí Ninho Trufado 500ml'));
  assert.ok(prompt.includes('Sempre ofereça borda recheada nas pizzas.'));
  assert.ok(prompt.includes('https://loja.exemplo.com/p/acai-da-praca'));
  assert.equal(DEFAULT_AUTO_REPLY.cooldownHours, 6);
  assert.equal(DEFAULT_AI_ASSISTANT.responseStyle, 'direct');
});
