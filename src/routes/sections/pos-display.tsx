import { lazy, Suspense } from 'react';

import { CONFIG } from 'src/config-global';

import { LoadingScreen } from 'src/components/loading-screen';

import { AuthGuard, ClaimsGuard, PermissionGuard } from 'src/auth/guard';

// ----------------------------------------------------------------------

const PosDisplayPage = lazy(() => import('src/pages/pos/display'));
const PosTerminalPage = lazy(() => import('src/pages/pos/terminal'));

function wrapPosGuard(node: React.ReactNode) {
  const guarded = (
    <ClaimsGuard>
      <PermissionGuard permission="pos">
        <Suspense fallback={<LoadingScreen />}>{node}</Suspense>
      </PermissionGuard>
    </ClaimsGuard>
  );

  return CONFIG.auth.skip ? <>{guarded}</> : <AuthGuard>{guarded}</AuthGuard>;
}

export const posDisplayRoutes = [
  {
    path: 'pos/display',
    element: wrapPosGuard(<PosDisplayPage />),
  },
  {
    path: 'pos/terminal',
    element: wrapPosGuard(<PosTerminalPage />),
  },
];
