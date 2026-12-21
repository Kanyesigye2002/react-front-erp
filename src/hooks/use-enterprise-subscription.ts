import type { Enterprise } from 'src/api/firestore/platform';
import type { EnterpriseSubscription } from 'src/api/firestore/billing';

import { useState, useEffect } from 'react';

import { subscribeEnterprise } from 'src/api/firestore/platform';

export type UseEnterpriseSubscriptionResult = {
  enterprise: Enterprise | null;
  subscription: EnterpriseSubscription | null;
  loading: boolean;
  error: Error | null;
};

export function useEnterpriseSubscription(
  enterpriseId?: string | null
): UseEnterpriseSubscriptionResult {
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [loading, setLoading] = useState(Boolean(enterpriseId));
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    if (!enterpriseId) {
      setEnterprise(null);
      setLoading(false);
      setError(null);
      return undefined;
    }

    setEnterprise(null);
    setError(null);
    setLoading(true);
    const unsub = subscribeEnterprise(
      enterpriseId,
      (ent) => {
        setEnterprise(ent);
        setLoading(false);
        setError(null);
      },
      (err) => {
        setEnterprise(null);
        setError(err);
        setLoading(false);
      }
    );
    return unsub;
  }, [enterpriseId]);

  return {
    enterprise,
    subscription: enterprise?.subscription ?? null,
    loading,
    error,
  };
}
