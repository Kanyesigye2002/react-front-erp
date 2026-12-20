import { lazy, Suspense } from 'react';

import { CONFIG } from 'src/config-global';

import { LoadingScreen } from 'src/components/loading-screen';

import { AuthGuard, ClaimsGuard, PermissionGuard } from 'src/auth/guard';

// ----------------------------------------------------------------------

const PosDisplayPage = lazy(() => import('src/pages/pos/display'));

const displayContent = (
  <ClaimsGuard>
    <PermissionGuard permission="pos">
      <Suspense fallback={<LoadingScreen />}>
        <PosDisplayPage />
      </Suspense>
    </PermissionGuard>
  </ClaimsGuard>
);

export const posDisplayRoutes = [
  {
    path: 'pos/display',
    element: CONFIG.auth.skip ? <>{displayContent}</> : <AuthGuard>{displayContent}</AuthGuard>,
  },
];
