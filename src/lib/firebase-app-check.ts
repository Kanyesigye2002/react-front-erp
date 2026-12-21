import type { FirebaseApp } from 'firebase/app';
import type { AppCheck } from 'firebase/app-check';

import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';

import { CONFIG } from 'src/config-global';

// ----------------------------------------------------------------------

type AppCheckDebugGlobal = typeof globalThis & {
  FIREBASE_APPCHECK_DEBUG_TOKEN?: boolean | string;
};

const initializedApps = new WeakSet<FirebaseApp>();

function resolveDebugToken(): boolean | string | undefined {
  const raw = (CONFIG.firebase.appCheckDebugToken || '').trim();
  if (!raw) {
    // Opt-in via env for localhost/CI when App Check Enforce is on. Never set on Amplify.
    return undefined;
  }
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return undefined;
  return raw;
}

/**
 * Activates Firebase App Check (reCAPTCHA Enterprise) once per FirebaseApp.
 * No-op when `VITE_FIREBASE_APPCHECK_SITE_KEY` is empty.
 */
export function ensureFirebaseAppCheck(app: FirebaseApp): AppCheck | null {
  const siteKey = CONFIG.firebase.appCheckSiteKey?.trim();
  if (!siteKey || !app?.options?.apiKey) return null;
  if (initializedApps.has(app)) return null;

  const debugToken = resolveDebugToken();
  if (debugToken !== undefined) {
    (globalThis as AppCheckDebugGlobal).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
  }

  try {
    const appCheck = initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true,
    });
    initializedApps.add(app);
    return appCheck;
  } catch (error) {
    // Already initialized (HMR) or provider misconfigured — do not crash the SPA.
    console.warn('Firebase App Check init skipped:', error);
    initializedApps.add(app);
    return null;
  }
}
