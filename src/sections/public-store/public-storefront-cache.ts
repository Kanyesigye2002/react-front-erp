import type { PublicStorefront } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

export type StorefrontFetcher = (slug: string) => Promise<PublicStorefront>;

export function createStorefrontCacheStore(fetcher: StorefrontFetcher) {
  const bySlug = new Map<string, PublicStorefront>();
  const inFlight = new Map<string, Promise<PublicStorefront>>();

  const get = (slug: string): PublicStorefront | null => bySlug.get(slug) ?? null;

  const hydrate = (slug: string, data: PublicStorefront): void => {
    if (!slug) return;
    bySlug.set(slug, data);
  };

  const fetchFresh = (slug: string): Promise<PublicStorefront> => {
    const running = inFlight.get(slug);
    if (running) return running;

    const promise = fetcher(slug)
      .then((data) => {
        bySlug.set(slug, data);
        return data;
      })
      .finally(() => {
        inFlight.delete(slug);
      });

    inFlight.set(slug, promise);
    return promise;
  };

  const ensure = (slug: string): Promise<PublicStorefront> => {
    const cached = bySlug.get(slug);
    if (cached) return Promise.resolve(cached);
    return fetchFresh(slug);
  };

  return {
    get,
    hydrate,
    ensure,
    refresh: fetchFresh,
  };
}
