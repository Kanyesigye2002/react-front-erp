const test = require('node:test');
const assert = require('node:assert/strict');

const { buildN8nTenantSnapshot, pushTenantSnapshotToN8n } = require('./n8n-sync');

test('buildN8nTenantSnapshot builds clean multi-tenant payload for Redis', () => {
  const snapshot = buildN8nTenantSnapshot({
    enterpriseId: 'ent-ds3i',
    enterprise: {
      tradeName: 'DS3I Desenvolvimento',
      onlineStore: {
        slug: 'ds3i',
        openingHours: [{ day: 1, open: '08:00', close: '18:00', closed: false }],
      },
      whatsappIntegration: {
        enabled: true,
        instanceName: 'ULTRA_DS3I',
        ownerAlertPhone: '(91) 98888-7777',
        autoReply: { enabled: true, cooldownHours: 6, onlyWhenStoreClosed: false },
        aiAssistant: { enabled: true, assistantName: 'Assistente DS3I', tone: 'friendly' },
      },
    },
    storeContext: {
      storeName: 'DS3I Desenvolvimento',
      slug: 'ds3i',
      catalogUrl: 'https://app.ds3i.com.br/p/ds3i',
      estimatedMinutes: 30,
      acceptDelivery: true,
      acceptPickup: true,
      defaultDeliveryFee: 5,
      paymentMethods: ['pix', 'cash'],
      products: [
        { name: 'Açaí 500ml', category: 'Açaís', price: 22.5, description: 'Puro' },
      ],
    },
    nowIso: '2026-12-21T21:30:00.000Z',
  });

  assert.equal(snapshot.enterpriseId, 'ent-ds3i');
  assert.equal(snapshot.instanceName, 'ULTRA_DS3I');
  assert.equal(snapshot.enabled, true);
  assert.equal(snapshot.catalogUrl, 'https://app.ds3i.com.br/p/ds3i');
  assert.equal(snapshot.ownerAlertPhone, '5591988887777');
  assert.equal(snapshot.autoReply.enabled, true);
  assert.equal(snapshot.aiAssistant.assistantName, 'Assistente DS3I');
  assert.equal(snapshot.products.length, 1);
  assert.equal(snapshot.openingHours.length, 1);
  assert.equal(snapshot.syncedAt, '2026-12-21T21:30:00.000Z');
});

test('pushTenantSnapshotToN8n skips gracefully when syncUrl is empty', async () => {
  const res = await pushTenantSnapshotToN8n({
    syncUrl: '',
    syncSecret: 'sec',
    snapshot: { instanceName: 'ULTRA_DS3I' },
  });
  assert.deepEqual(res, { synced: false, warning: null });
});

test('pushTenantSnapshotToN8n sends x-erp-sync-secret header and returns synced true on 200', async () => {
  let captured = null;
  const fakeFetch = async (url, init) => {
    captured = { url, init };
    return { ok: true, status: 200, text: async () => '{"ok":true}' };
  };

  const res = await pushTenantSnapshotToN8n({
    syncUrl: 'https://webhook.ds3i.com.br/webhook/erp-whatsapp-sync',
    syncSecret: 'secret-123',
    snapshot: { instanceName: 'ULTRA_DS3I', enabled: true },
    fetchImpl: fakeFetch,
  });

  assert.deepEqual(res, { synced: true, warning: null });
  assert.equal(captured.url, 'https://webhook.ds3i.com.br/webhook/erp-whatsapp-sync');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers['x-erp-sync-secret'], 'secret-123');
  assert.equal(JSON.parse(captured.init.body).instanceName, 'ULTRA_DS3I');
});

test('pushTenantSnapshotToN8n returns non-fatal warning on HTTP error or network failure', async () => {
  const errFetch = async () => ({
    ok: false,
    status: 401,
    text: async () => '{"error":"unauthorized"}',
  });

  const res401 = await pushTenantSnapshotToN8n({
    syncUrl: 'https://webhook.ds3i.com.br/webhook/erp-whatsapp-sync',
    syncSecret: 'wrong',
    snapshot: { instanceName: 'ULTRA_DS3I' },
    fetchImpl: errFetch,
  });
  assert.equal(res401.synced, false);
  assert.ok(res401.warning.includes('401'));

  const throwFetch = async () => {
    throw new Error('ECONNREFUSED');
  };
  const resNet = await pushTenantSnapshotToN8n({
    syncUrl: 'https://webhook.ds3i.com.br/webhook/erp-whatsapp-sync',
    syncSecret: 'sec',
    snapshot: { instanceName: 'ULTRA_DS3I' },
    fetchImpl: throwFetch,
  });
  assert.equal(resNet.synced, false);
  assert.ok(resNet.warning.includes('ECONNREFUSED'));
});
