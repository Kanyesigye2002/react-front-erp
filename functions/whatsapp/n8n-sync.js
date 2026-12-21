const { normalizeBrWhatsappNumber } = require('./evolution-client');
const { normalizeAutoReplyConfig, normalizeAiAssistantConfig } = require('./ai-assistant');

// ----------------------------------------------------------------------

const DEFAULT_SYNC_TIMEOUT_MS = 8000;

function buildN8nTenantSnapshot({
  enterpriseId,
  enterprise = {},
  storeContext = {},
  nowIso = new Date().toISOString(),
}) {
  const wa = enterprise.whatsappIntegration || {};
  const onlineStore = enterprise.onlineStore || {};
  const instanceName = String(wa.instanceName || '').trim();
  const ownerAlertPhone = wa.ownerAlertPhone
    ? normalizeBrWhatsappNumber(wa.ownerAlertPhone)
    : '';

  return {
    enterpriseId: String(enterpriseId || ''),
    instanceName,
    enabled: wa.enabled !== false,
    storeName: String(
      storeContext.storeName || enterprise.tradeName || enterprise.name || 'Nossa Loja'
    ),
    storeSlug: String(storeContext.slug || onlineStore.slug || '').trim(),
    catalogUrl: String(storeContext.catalogUrl || '').trim(),
    ownerAlertPhone,
    openingHours: Array.isArray(onlineStore.openingHours) ? onlineStore.openingHours : [],
    estimatedMinutes: Number(storeContext.estimatedMinutes || onlineStore.estimatedMinutes || 35),
    acceptDelivery: storeContext.acceptDelivery !== false,
    acceptPickup: storeContext.acceptPickup !== false,
    defaultDeliveryFee: Number(storeContext.defaultDeliveryFee || 0),
    paymentMethods: Array.isArray(storeContext.paymentMethods)
      ? storeContext.paymentMethods
      : ['pix', 'cash', 'credit_card', 'debit_card'],
    autoReply: normalizeAutoReplyConfig(wa.autoReply),
    aiAssistant: normalizeAiAssistantConfig(wa.aiAssistant),
    products: Array.isArray(storeContext.products) ? storeContext.products.slice(0, 40) : [],
    syncedAt: nowIso,
  };
}

async function pushTenantSnapshotToN8n({
  syncUrl,
  syncSecret,
  snapshot,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_SYNC_TIMEOUT_MS,
}) {
  const cleanUrl = String(syncUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\/.+/i.test(cleanUrl)) {
    return { synced: false, warning: null };
  }
  if (!snapshot || !snapshot.instanceName) {
    return { synced: false, warning: 'Instância WhatsApp ainda não definida para sincronização.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (syncSecret) {
      headers['x-erp-sync-secret'] = String(syncSecret);
    }

    const res = await fetchImpl(cleanUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(snapshot),
      signal: controller.signal,
    });

    if (!res.ok) {
      const bodyPreview = await res.text().catch(() => '');
      return {
        synced: false,
        warning: `n8n retornou HTTP ${res.status}${bodyPreview ? `: ${bodyPreview.slice(0, 120)}` : ''}`,
      };
    }

    return { synced: true, warning: null };
  } catch (err) {
    const msg =
      err?.name === 'AbortError'
        ? `Timeout (${timeoutMs}ms) ao sincronizar com n8n.`
        : String(err?.message || 'Erro de rede ao sincronizar com n8n.');
    return { synced: false, warning: msg };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  buildN8nTenantSnapshot,
  pushTenantSnapshotToN8n,
};
