/**
 * Cadastra os 12 novos pratos da Super Açaí (ent-super-acai):
 * - 8 Pratos Executivos (SKUs 029–036)
 * - 4 Pratos Baixa Caloria (SKUs 037–040)
 *
 * Baixa uma foto semelhante para cada prato, faz upload para o Firebase Storage
 * da empresa (enterprises/ent-super-acai/products/prod-XXX.jpg) e grava os
 * documentos de forma idempotente (merge: true).
 *
 * Modos de autenticação:
 *   1) Firebase Admin SDK (service account):
 *      GOOGLE_APPLICATION_CREDENTIALS=/caminho/serviceAccount.json node scripts/seed-super-acai-pratos.mjs
 *   2) Firebase Client SDK (admin do tenant + .env):
 *      SEED_ADMIN_EMAIL=... SEED_ADMIN_PASSWORD=... node scripts/seed-super-acai-pratos.mjs
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const PROJECT_ID = 'checkout-shop-b5bb3';
const ENTERPRISE_ID = 'ent-super-acai';
const DEFAULT_PRICE = 29.9;
const now = new Date().toISOString();

const EXECUTIVO_DESC =
  'Acompanha: arroz, feijão, batata frita, farofa e salada de maionese.';
const BAIXA_CALORIA_DESC =
  'Acompanha: arroz integral com chia, feijão, batata doce, farofa e salada (leguminosas, alface e tomate).';

const NEW_DISHES = [
  // Pratos Executivos (8)
  {
    sku: '029',
    name: 'Bife acebolado com creme ao queijo',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1600891964092-4316c288032e?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '030',
    name: 'Bife a cavalo',
    category: 'Pratos Executivos',
    description:
      'Acompanha: ovo frito, arroz, feijão, batata frita, farofa e salada de maionese.',
    sourceImageUrl:
      'https://images.unsplash.com/photo-1544025162-d76694265947?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '031',
    name: 'Parmegiana de frango',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1632778149955-e80f8ceca2e8?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '032',
    name: 'Parmegiana de carne',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1555939594-58d7cb561ad1?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '033',
    name: 'Filé de dourada na chapa',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '034',
    name: 'Filé de frango na chapa',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '035',
    name: 'Pescada Gó empanada na farinha Panko',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1580476262798-bddd9f4b7369?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '036',
    name: 'Filé de frango empanado',
    category: 'Pratos Executivos',
    description: EXECUTIVO_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1562967914-608f82629710?w=900&q=80&auto=format&fit=crop',
  },

  // Pratos Baixa Caloria (4)
  {
    sku: '037',
    name: 'Filé de frango na chapa (Baixa Caloria)',
    category: 'Baixa Caloria',
    description: BAIXA_CALORIA_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1532550907401-a500c9a57435?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '038',
    name: 'Bife acebolado (Baixa Caloria)',
    category: 'Baixa Caloria',
    description: BAIXA_CALORIA_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '039',
    name: 'Filé de dourada na chapa (Baixa Caloria)',
    category: 'Baixa Caloria',
    description: BAIXA_CALORIA_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1467003909585-2f8a72700288?w=900&q=80&auto=format&fit=crop',
  },
  {
    sku: '040',
    name: 'Omelete de seletos',
    category: 'Baixa Caloria',
    description: BAIXA_CALORIA_DESC,
    sourceImageUrl:
      'https://images.unsplash.com/photo-1510693206972-df098062cb71?w=900&q=80&auto=format&fit=crop',
  },
];

function loadDotEnv() {
  const env = {};
  if (!existsSync('.env')) return env;
  const lines = readFileSync('.env', 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    env[key] = val;
  }
  return env;
}

async function downloadImage(sourceUrl) {
  const res = await fetch(sourceUrl);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ao baixar imagem ${sourceUrl}`);
  }
  const contentType = res.headers.get('content-type') || 'image/jpeg';
  if (!contentType.startsWith('image/')) {
    throw new Error(`Content-Type inválido (${contentType}) em ${sourceUrl}`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return { buffer, contentType };
}

function buildProductPayload(item, imageUrl) {
  return {
    name: item.name,
    sku: item.sku,
    type: 'finished',
    category: item.category,
    description: item.description,
    unit: 'un',
    salePrice: DEFAULT_PRICE,
    servingTemperature: 'hot',
    showOnline: true,
    active: true,
    ...(imageUrl ? { imageUrl } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

async function runWithAdminSdk() {
  const { getFirestore } = await import('firebase-admin/firestore');
  const { getStorage } = await import('firebase-admin/storage');
  const { cert, getApps, initializeApp, applicationDefault } = await import('firebase-admin/app');

  const storageBucket = process.env.FIREBASE_STORAGE_BUCKET || 'checkout-shop-b5bb3.appspot.com';
  const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!getApps().length) {
    if (credPath) {
      const sa = JSON.parse(readFileSync(credPath, 'utf8'));
      initializeApp({
        credential: cert(sa),
        projectId: sa.project_id || PROJECT_ID,
        storageBucket,
      });
    } else {
      initializeApp({
        credential: applicationDefault(),
        projectId: PROJECT_ID,
        storageBucket,
      });
    }
  }

  const db = getFirestore();
  const bucket = getStorage().bucket(storageBucket);
  const batch = db.batch();
  let storageCount = 0;

  for (const item of NEW_DISHES) {
    const docId = `prod-${item.sku}`;
    let imageUrl = item.sourceImageUrl;
    try {
      const { buffer, contentType } = await downloadImage(item.sourceImageUrl);
      const token = randomUUID();
      const destPath = `enterprises/${ENTERPRISE_ID}/products/${docId}.jpg`;
      await bucket.file(destPath).save(buffer, {
        contentType,
        resumable: false,
        metadata: {
          cacheControl: 'public, max-age=31536000',
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
      imageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destPath)}?alt=media&token=${token}`;
      storageCount += 1;
      console.log(`[OK] ${docId} (${item.name}) -> Storage`);
    } catch (err) {
      console.warn(`[WARN] ${docId}: ${err?.message} (usando URL externa)`);
    }

    batch.set(
      db.doc(`enterprises/${ENTERPRISE_ID}/products/${docId}`),
      buildProductPayload(item, imageUrl),
      { merge: true }
    );
  }

  await batch.commit();
  console.log(
    `Seeded ${NEW_DISHES.length} products into enterprises/${ENTERPRISE_ID}/products (${storageCount} images in Storage).`
  );
}

async function runWithClientSdk() {
  const { initializeApp } = await import('firebase/app');
  const { getAuth, signInWithEmailAndPassword } = await import('firebase/auth');
  const { doc, setDoc, getFirestore } = await import('firebase/firestore');
  const { ref, getStorage, uploadBytes, getDownloadURL } = await import('firebase/storage');

  const dotEnv = loadDotEnv();
  const firebaseConfig = {
    apiKey: process.env.VITE_FIREBASE_API_KEY || dotEnv.VITE_FIREBASE_API_KEY,
    authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN || dotEnv.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.VITE_FIREBASE_PROJECT_ID || dotEnv.VITE_FIREBASE_PROJECT_ID || PROJECT_ID,
    storageBucket:
      process.env.VITE_FIREBASE_STORAGE_BUCKET ||
      dotEnv.VITE_FIREBASE_STORAGE_BUCKET ||
      'checkout-shop-b5bb3.appspot.com',
    messagingSenderId:
      process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || dotEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.VITE_FIREBASE_APP_ID || dotEnv.VITE_FIREBASE_APP_ID,
  };

  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  await signInWithEmailAndPassword(
    auth,
    process.env.SEED_ADMIN_EMAIL,
    process.env.SEED_ADMIN_PASSWORD
  );

  const db = getFirestore(app);
  const storage = getStorage(app);
  let storageCount = 0;

  for (const item of NEW_DISHES) {
    const docId = `prod-${item.sku}`;
    let imageUrl = item.sourceImageUrl;
    try {
      const { buffer, contentType } = await downloadImage(item.sourceImageUrl);
      const destRef = ref(storage, `enterprises/${ENTERPRISE_ID}/products/${docId}.jpg`);
      await uploadBytes(destRef, buffer, {
        contentType,
        cacheControl: 'public, max-age=31536000',
      });
      imageUrl = await getDownloadURL(destRef);
      storageCount += 1;
      console.log(`[OK] ${docId} (${item.name}) -> Storage`);
    } catch (err) {
      console.warn(`[WARN] ${docId}: ${err?.message} (usando URL externa)`);
    }

    await setDoc(
      doc(db, `enterprises/${ENTERPRISE_ID}/products/${docId}`),
      buildProductPayload(item, imageUrl),
      { merge: true }
    );
  }

  console.log(
    `Seeded ${NEW_DISHES.length} products into enterprises/${ENTERPRISE_ID}/products (${storageCount} images in Storage).`
  );
  process.exit(0);
}

if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
  await runWithClientSdk();
} else {
  await runWithAdminSdk();
}
console.log('ALL DONE!');
