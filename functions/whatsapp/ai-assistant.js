// ----------------------------------------------------------------------
// WhatsApp Auto-Reply & Per-Tenant AI Assistant Domain Helpers
// ----------------------------------------------------------------------

const DAY_NAMES_PT = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

const PAYMENT_LABELS_PT = {
  pix: 'PIX',
  cash: 'Dinheiro',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
};

const DEFAULT_AUTO_REPLY = {
  enabled: false,
  cooldownHours: 6,
  onlyWhenStoreClosed: false,
  messageTemplate:
    'Olá! 👋 Bem-vindo(a) à *{{loja}}*!\n\nVocê pode ver nosso cardápio completo e fazer seu pedido online por aqui:\n{{link}}\n\n{{horario}}',
};

const DEFAULT_AI_ASSISTANT = {
  enabled: false,
  assistantName: 'Atendente Virtual',
  responseStyle: 'direct',
  tone: 'friendly',
  emojiUsage: 'moderate',
  useAdvancedPrompt: false,
  customInstructions: '',
  orderAction: 'send_catalog_link',
  humanHandoffMode: 'on_insistence',
  handoffPauseMinutes: 30,
  catalogLinkMode: 'first_and_on_request',
  fixedOpeningMessage: '',
};

function normalizeAutoReplyConfig(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUTO_REPLY };
  const cooldown = Number(raw.cooldownHours);
  return {
    enabled: Boolean(raw.enabled),
    cooldownHours:
      Number.isFinite(cooldown) && cooldown >= 1 && cooldown <= 48
        ? Math.round(cooldown)
        : DEFAULT_AUTO_REPLY.cooldownHours,
    onlyWhenStoreClosed: Boolean(raw.onlyWhenStoreClosed),
    messageTemplate:
      typeof raw.messageTemplate === 'string' && raw.messageTemplate.trim()
        ? raw.messageTemplate.trim().slice(0, 1500)
        : DEFAULT_AUTO_REPLY.messageTemplate,
  };
}

function normalizeAiAssistantConfig(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AI_ASSISTANT };
  const pause = Number(raw.handoffPauseMinutes);
  return {
    enabled: Boolean(raw.enabled),
    assistantName:
      typeof raw.assistantName === 'string' && raw.assistantName.trim()
        ? raw.assistantName.trim().slice(0, 60)
        : DEFAULT_AI_ASSISTANT.assistantName,
    responseStyle: raw.responseStyle === 'detailed' ? 'detailed' : 'direct',
    tone:
      raw.tone === 'professional' || raw.tone === 'casual' || raw.tone === 'friendly'
        ? raw.tone
        : 'friendly',
    emojiUsage:
      raw.emojiUsage === 'none' || raw.emojiUsage === 'high' || raw.emojiUsage === 'moderate'
        ? raw.emojiUsage
        : 'moderate',
    useAdvancedPrompt: Boolean(raw.useAdvancedPrompt),
    customInstructions:
      typeof raw.customInstructions === 'string' ? raw.customInstructions.trim().slice(0, 2000) : '',
    orderAction: raw.orderAction === 'guide_then_link' ? 'guide_then_link' : 'send_catalog_link',
    humanHandoffMode:
      raw.humanHandoffMode === 'never' ||
      raw.humanHandoffMode === 'on_request' ||
      raw.humanHandoffMode === 'on_insistence'
        ? raw.humanHandoffMode
        : 'on_insistence',
    handoffPauseMinutes:
      Number.isFinite(pause) && pause >= 5 && pause <= 240
        ? Math.round(pause)
        : DEFAULT_AI_ASSISTANT.handoffPauseMinutes,
    catalogLinkMode:
      raw.catalogLinkMode === 'on_request_only' ? 'on_request_only' : 'first_and_on_request',
    fixedOpeningMessage:
      typeof raw.fixedOpeningMessage === 'string'
        ? raw.fixedOpeningMessage.trim().slice(0, 500)
        : '',
  };
}

function extractMessageText(message) {
  if (!message || typeof message !== 'object') return '';
  if (typeof message.conversation === 'string') return message.conversation.trim();
  if (typeof message.extendedTextMessage?.text === 'string') {
    return message.extendedTextMessage.text.trim();
  }
  if (typeof message.imageMessage?.caption === 'string') {
    return message.imageMessage.caption.trim();
  }
  if (typeof message.buttonsResponseMessage?.selectedDisplayText === 'string') {
    return message.buttonsResponseMessage.selectedDisplayText.trim();
  }
  if (typeof message.listResponseMessage?.title === 'string') {
    return message.listResponseMessage.title.trim();
  }
  return '';
}

function extractInboundMessage(payload) {
  if (!payload || typeof payload !== 'object') return null;

  const eventName = String(payload.event || '').toLowerCase();
  if (eventName && !eventName.includes('messages.upsert') && !eventName.includes('messages_upsert')) {
    return null;
  }

  const instanceName = String(payload.instance || payload.instanceName || '').trim();
  const rawData = Array.isArray(payload.data) ? payload.data[0] : payload.data;
  if (!instanceName || !rawData || typeof rawData !== 'object') return null;

  const key = rawData.key || {};
  if (key.fromMe === true) return null;

  const remoteJid = String(key.remoteJid || '').trim();
  if (!remoteJid || remoteJid.endsWith('@g.us') || remoteJid === 'status@broadcast') {
    return null;
  }

  const phone = remoteJid.replace(/@.*$/, '').replace(/\D/g, '');
  if (phone.length < 10) return null;

  const text = extractMessageText(rawData.message);
  if (!text) return null;

  return {
    instanceName,
    messageId: String(key.id || '').trim() || `${phone}-${Date.now()}`,
    phone,
    pushName: String(rawData.pushName || '').trim(),
    text,
  };
}

function shouldSendAutoReply(lastAutoReplyAt, cooldownHours, nowMs = Date.now()) {
  if (!lastAutoReplyAt) return true;
  const lastMs = Date.parse(lastAutoReplyAt);
  if (!Number.isFinite(lastMs)) return true;
  const windowMs = Math.max(1, Number(cooldownHours || 6)) * 60 * 60 * 1000;
  return nowMs - lastMs >= windowMs;
}

function parseHmToMinutes(hm) {
  const [h, m] = String(hm || '')
    .split(':')
    .map((v) => Number(v));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function evaluateStoreOpenStatus(openingHours, nowDate = new Date()) {
  if (!Array.isArray(openingHours) || openingHours.length === 0) {
    return { isOpen: true, summary: 'Atendimento disponível pelo cardápio online.' };
  }

  const currentDay = nowDate.getDay();
  const currentMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const todayRule = openingHours.find((h) => Number(h.day) === currentDay);

  if (todayRule && !todayRule.closed) {
    const openMin = parseHmToMinutes(todayRule.open);
    const closeMin = parseHmToMinutes(todayRule.close);
    if (openMin !== null && closeMin !== null) {
      const isOpenNow =
        closeMin >= openMin
          ? currentMinutes >= openMin && currentMinutes <= closeMin
          : currentMinutes >= openMin || currentMinutes <= closeMin;
      if (isOpenNow) {
        return {
          isOpen: true,
          summary: `Aberta agora (hoje até ${todayRule.close}).`,
        };
      }
      if (currentMinutes < openMin) {
        return {
          isOpen: false,
          summary: `Fechada agora. Abre hoje às ${todayRule.open}.`,
        };
      }
    }
  }

  // Find next open day
  for (let offset = 1; offset <= 7; offset += 1) {
    const nextDay = (currentDay + offset) % 7;
    const rule = openingHours.find((h) => Number(h.day) === nextDay && !h.closed && h.open);
    if (rule) {
      const dayLabel = offset === 1 ? `amanhã, ${DAY_NAMES_PT[nextDay]}` : DAY_NAMES_PT[nextDay];
      return {
        isOpen: false,
        summary: `Fechada agora e reabre ${dayLabel}, às ${rule.open}.`,
      };
    }
  }

  return { isOpen: false, summary: 'Fechada no momento.' };
}

const HUMAN_INTENT_REGEX =
  /\b(atendente|humano|pessoa|falar com algu[eé]m|gerente|suporte humano|quero falar com voce|chamar algu[eé]m)\b/i;

function detectHumanHandoff(messageText, mode, previousInsistenceCount = 0) {
  const normalizedMode = mode || 'on_insistence';
  if (normalizedMode === 'never') {
    return { shouldHandoff: false, nextInsistenceCount: 0 };
  }

  const wantsHuman = HUMAN_INTENT_REGEX.test(String(messageText || ''));
  if (!wantsHuman) {
    return { shouldHandoff: false, nextInsistenceCount: Number(previousInsistenceCount || 0) };
  }

  if (normalizedMode === 'on_request') {
    return { shouldHandoff: true, nextInsistenceCount: Number(previousInsistenceCount || 0) + 1 };
  }

  const nextCount = Number(previousInsistenceCount || 0) + 1;
  return {
    shouldHandoff: nextCount >= 2,
    nextInsistenceCount: nextCount,
  };
}

function renderAutoReplyMessage(autoReplyConfig, storeContext) {
  const cfg = normalizeAutoReplyConfig(autoReplyConfig);
  const vars = {
    loja: storeContext.storeName || 'nossa loja',
    link: storeContext.catalogUrl || '',
    horario: storeContext.hoursSummary || '',
  };
  return cfg.messageTemplate
    .replace(/\{\{(\w+)\}\}/g, (_, key) => (vars[key] != null ? String(vars[key]) : ''))
    .trim();
}

function buildSystemPrompt(storeContext, aiConfig) {
  const cfg = normalizeAiAssistantConfig(aiConfig);

  const styleLine =
    cfg.responseStyle === 'detailed'
      ? 'Seja detalhado(a) e consultivo(a), explicando ingredientes e diferenciais.'
      : 'Seja objetivo(a), curto(a) e direto(a) (ideal para WhatsApp, 2 a 4 frases curtas).';

  const toneLine =
    cfg.tone === 'professional'
      ? 'Use um tom profissional, cordial e respeitoso.'
      : cfg.tone === 'casual'
        ? 'Use um tom descontraído e próximo, como um atendente amigável.'
        : 'Use um tom feliz, acolhedor e educado.';

  const emojiLine =
    cfg.emojiUsage === 'none'
      ? 'NÃO use emojis.'
      : cfg.emojiUsage === 'high'
        ? 'Use emojis expressivos com frequência para deixar a conversa animada.'
        : 'Use emojis de forma moderada (1 a 3 por mensagem).';

  const catalogLines = (storeContext.products || [])
    .slice(0, 40)
    .map((p) => {
      const price = Number(p.price || 0)
        .toFixed(2)
        .replace('.', ',');
      const desc = p.description ? ` — ${String(p.description).slice(0, 80)}` : '';
      const cat = p.category ? `[${p.category}] ` : '';
      return `- ${cat}${p.name}: R$ ${price}${desc}`;
    })
    .join('\n');

  const paymentLabels = (storeContext.paymentMethods || [])
    .map((m) => PAYMENT_LABELS_PT[m] || m)
    .join(', ');

  const fulfillmentParts = [];
  if (storeContext.acceptDelivery) {
    const fee = Number(storeContext.defaultDeliveryFee || 0)
      .toFixed(2)
      .replace('.', ',');
    fulfillmentParts.push(`Entrega (taxa padrão R$ ${fee})`);
  }
  if (storeContext.acceptPickup) fulfillmentParts.push('Retirada no local');

  const lines = [
    `Você é ${cfg.assistantName}, atendente virtual oficial da loja "${storeContext.storeName}" no WhatsApp.`,
    'Responda sempre em Português do Brasil.',
    styleLine,
    toneLine,
    emojiLine,
    '',
    '### Dados reais da loja (NUNCA invente informações fora disto):',
    `- Status atual: ${storeContext.hoursSummary}`,
    `- Tempo médio de preparo/entrega: ~${storeContext.estimatedMinutes || 35} min`,
    `- Modalidades: ${fulfillmentParts.join(' e ') || 'Consulte no cardápio'}`,
    `- Formas de pagamento: ${paymentLabels || 'Consulte no cardápio'}`,
    storeContext.catalogUrl ? `- Link oficial do cardápio online: ${storeContext.catalogUrl}` : '',
    '',
    '### Cardápio ativo (recomende APENAS itens desta lista com estes preços):',
    catalogLines || '- Cardápio disponível pelo link oficial.',
    '',
    '### Regras obrigatórias:',
    '1. Ajude o cliente a escolher produtos, tire dúvidas sobre horários, entrega e pagamento.',
    '2. Quando o cliente demonstrar intenção de fazer pedido (ou na primeira interação, se configurado), envie o link oficial do cardápio online para ele finalizar o pedido com segurança.',
    '3. Nunca invente produtos, preços, cupons ou prazos que não estejam acima.',
    '4. Nunca confirme um pedido como registrado no sistema — oriente o cliente a finalizar pelo link do cardápio.',
  ];

  if (cfg.fixedOpeningMessage) {
    lines.push(`5. Na primeira saudação, procure abrir com: "${cfg.fixedOpeningMessage}"`);
  }

  if (cfg.useAdvancedPrompt && cfg.customInstructions) {
    lines.push('', '### Instruções personalizadas da loja:', cfg.customInstructions);
  }

  return lines.filter(Boolean).join('\n');
}

function buildDeterministicFallbackReply(storeContext, autoReplyConfig, userMessage) {
  const text = String(userMessage || '').toLowerCase();
  const topProducts = (storeContext.products || []).slice(0, 3);
  const linkLine = storeContext.catalogUrl
    ? `\n\nVocê pode conferir o cardápio completo e fazer seu pedido aqui:\n${storeContext.catalogUrl}`
    : '';

  if (/recomen|suges|mais vendid|card[aá]pio|tem o que/.test(text) && topProducts.length > 0) {
    const recList = topProducts
      .map(
        (p) =>
          `• ${p.name} (R$ ${Number(p.price || 0)
            .toFixed(2)
            .replace('.', ',')})`
      )
      .join('\n');
    return `Olá! Na *${storeContext.storeName}*, recomendo muito:\n${recList}\n\n${storeContext.hoursSummary}${linkLine}`;
  }

  if (/hor[aá]rio|abert|fechad/.test(text)) {
    return `Olá! Sobre nosso horário na *${storeContext.storeName}*: ${storeContext.hoursSummary}${linkLine}`;
  }

  return renderAutoReplyMessage(autoReplyConfig, storeContext);
}

module.exports = {
  DEFAULT_AUTO_REPLY,
  DEFAULT_AI_ASSISTANT,
  normalizeAutoReplyConfig,
  normalizeAiAssistantConfig,
  extractInboundMessage,
  shouldSendAutoReply,
  evaluateStoreOpenStatus,
  detectHumanHandoff,
  renderAutoReplyMessage,
  buildSystemPrompt,
  buildDeterministicFallbackReply,
};
