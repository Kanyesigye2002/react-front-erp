const { normalizeBrWhatsappNumber } = require('./evolution-client');
const { normalizeAutoReplyConfig, normalizeAiAssistantConfig } = require('./ai-assistant');

// ----------------------------------------------------------------------

const DEFAULT_SYNC_TIMEOUT_MS = 8000;

const ORDER_STATUS_LABELS = {
  pending: 'Aguardando confirmação',
  accepted: 'Aceito / Em preparo',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  delivered: 'Entregue',
  completed: 'Concluído',
  rejected: 'Recusado',
  cancelled: 'Cancelado',
};

function phoneDigitsOnly(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/**
 * Normalizes a Brazilian phone number into a canonical 10-digit key (DDD + last 8 digits),
 * bridging WhatsApp JIDs that omit the 9th digit (e.g. 554199601055 vs (41) 99960-1055).
 */
function normalizeBrPhoneKey(raw) {
  let digits = phoneDigitsOnly(raw);
  if (!digits) return '';
  if (digits.startsWith('55') && digits.length >= 12) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits[2] === '9') {
    return digits.slice(0, 2) + digits.slice(3);
  }
  if (digits.length === 10) {
    return digits;
  }
  return digits.slice(-10);
}

function brPhonesMatch(a, b) {
  const ka = normalizeBrPhoneKey(a);
  const kb = normalizeBrPhoneKey(b);
  if (ka.length < 10 || kb.length < 10) return false;
  return ka === kb;
}

function formatAddressFromParts(parts = {}) {
  const street = String(parts.street || parts.address || '').trim();
  const number = String(parts.number || parts.addressNumber || '').trim();
  const complement = String(parts.complement || '').trim();
  const neighborhood = String(parts.neighborhood || '').trim();
  const city = String(parts.city || '').trim();
  const state = String(parts.state || '').trim();
  const cep = String(parts.cep || parts.zipCode || '').trim();

  const line1 = [street, number].filter(Boolean).join(', ');
  const line2 = [complement, neighborhood].filter(Boolean).join(' - ');
  const line3 = [city, state].filter(Boolean).join('/');
  return [line1, line2, line3, cep ? `CEP ${cep}` : ''].filter(Boolean).join(' · ');
}

function mapOrderItems(items) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 15).map((item) => ({
    name: String(item?.productName || item?.name || 'Item').trim(),
    qty: Number(item?.qty || item?.quantity || 1),
    unitPrice: Number(item?.unitPrice || item?.price || 0),
    ...(item?.notes ? { notes: String(item.notes).trim().slice(0, 80) } : {}),
  }));
}

function buildCustomerContextPayload({ customer = null, orders = [], sales = [] } = {}) {
  const sortedOrders = Array.isArray(orders)
    ? [...orders].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    : [];
  const sortedSales = Array.isArray(sales)
    ? [...sales].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    : [];

  const latestOnline = sortedOrders[0] || null;
  const latestSale = sortedSales[0] || null;
  const latest = latestOnline || latestSale;

  if (!customer && !latest) {
    return {
      found: false,
      customer: null,
      lastOrder: null,
      recentOrdersCount: 0,
      source: 'none',
    };
  }

  const orderAddrFields = latestOnline?.customerAddressFields || {};
  const addressParts = {
    street: customer?.address || customer?.street || orderAddrFields.street || '',
    number: customer?.addressNumber || customer?.number || orderAddrFields.number || '',
    complement: customer?.complement || orderAddrFields.complement || '',
    neighborhood: customer?.neighborhood || orderAddrFields.neighborhood || '',
    city: customer?.city || orderAddrFields.city || '',
    state: customer?.state || orderAddrFields.state || '',
    cep: customer?.zipCode || customer?.cep || orderAddrFields.cep || '',
  };
  const formattedParts = formatAddressFromParts(addressParts);
  const fullAddress =
    formattedParts ||
    String(latestOnline?.customerAddress || latestSale?.customerAddress || '').trim();

  const customerPayload = {
    id: customer?.id ? String(customer.id) : null,
    name: String(
      customer?.name || latestOnline?.customerName || latestSale?.customerName || ''
    ).trim(),
    phone: String(
      customer?.phone ||
        customer?.whatsapp ||
        latestOnline?.customerPhone ||
        latestSale?.customerPhone ||
        ''
    ).trim(),
    fullAddress,
    ...addressParts,
  };

  let lastOrder = null;
  if (latest) {
    const rawStatus = String(latest.fulfillmentStatus || latest.status || 'completed');
    lastOrder = {
      id: String(latest.id || ''),
      code: String(latest.code || latest.id || ''),
      status: String(latest.status || 'completed'),
      fulfillmentStatus: rawStatus,
      statusLabel: ORDER_STATUS_LABELS[rawStatus] || ORDER_STATUS_LABELS[latest.status] || rawStatus,
      createdAt: String(latest.createdAt || ''),
      total: Number(latest.total || 0),
      deliveryType: String(latest.deliveryType || (latestOnline ? 'delivery' : 'pos')),
      paymentMethod: String(
        latest.paymentMethod ||
          (Array.isArray(latest.payments) && latest.payments[0]?.method) ||
          ''
      ),
      customerAddress: String(latest.customerAddress || fullAddress || '').trim(),
      items: mapOrderItems(latest.items),
    };
  }

  return {
    found: true,
    customer: customerPayload,
    lastOrder,
    recentOrdersCount: sortedOrders.length || sortedSales.length,
    source: customer ? 'customers' : latestOnline ? 'onlineOrders' : 'sales',
  };
}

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
  brPhonesMatch,
  normalizeBrPhoneKey,
  buildN8nTenantSnapshot,
  pushTenantSnapshotToN8n,
  buildCustomerContextPayload,
};
