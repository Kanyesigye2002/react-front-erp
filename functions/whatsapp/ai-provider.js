// ----------------------------------------------------------------------
// Platform LLM Provider Client (Gemini & OpenAI via Node 22 native fetch)
// ----------------------------------------------------------------------

const DEFAULT_TIMEOUT_MS = 15000;

function getDefaultModelForProvider(provider) {
  return provider === 'openai' ? 'gpt-4o-mini' : 'gemini-2.5-flash';
}

function getProviderConfig(override = null) {
  const provider = String(override?.provider || process.env.AI_PROVIDER || 'gemini')
    .trim()
    .toLowerCase();
  const normalizedProvider = provider === 'openai' ? 'openai' : 'gemini';

  const apiKey = String(
    override?.apiKey ||
      process.env.AI_API_KEY ||
      (normalizedProvider === 'openai' ? process.env.OPENAI_API_KEY : process.env.GEMINI_API_KEY) ||
      ''
  ).trim();

  const model = String(
    override?.model || process.env.AI_MODEL || getDefaultModelForProvider(normalizedProvider)
  ).trim();

  return { provider: normalizedProvider, apiKey, model };
}

function isAiProviderConfigured(override = null) {
  const { apiKey } = getProviderConfig(override);
  return Boolean(apiKey);
}

async function callOpenAi({ apiKey, model, systemPrompt, messages, temperature, maxTokens, signal }) {
  const payload = {
    model,
    temperature,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      ...messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || ''),
      })),
    ],
  };

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `OpenAI HTTP ${res.status}`);
  }
  const text = String(json?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('OpenAI returned empty completion');
  return { text, provider: 'openai', model };
}

async function callGemini({ apiKey, model, systemPrompt, messages, temperature, maxTokens, signal }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: String(m.content || '') }],
  }));

  const payload = {
    systemInstruction: {
      parts: [{ text: systemPrompt }],
    },
    contents,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens,
    },
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Gemini HTTP ${res.status}`);
  }

  const parts = json?.candidates?.[0]?.content?.parts || [];
  const text = parts
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();
  if (!text) throw new Error('Gemini returned empty completion');
  return { text, provider: 'gemini', model };
}

async function generateLlmCompletion({
  systemPrompt,
  messages,
  temperature = 0.4,
  maxTokens = 320,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  providerOverride = null,
}) {
  const { provider, apiKey, model } = getProviderConfig(providerOverride);
  if (!apiKey) {
    throw new Error('AI_API_KEY is not configured');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    if (provider === 'openai') {
      return await callOpenAi({
        apiKey,
        model,
        systemPrompt,
        messages,
        temperature,
        maxTokens,
        signal: controller.signal,
      });
    }
    return await callGemini({
      apiKey,
      model,
      systemPrompt,
      messages,
      temperature,
      maxTokens,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  getProviderConfig,
  isAiProviderConfigured,
  generateLlmCompletion,
  getDefaultModelForProvider,
};
