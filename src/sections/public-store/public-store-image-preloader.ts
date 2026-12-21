import type { PublicStorefront } from 'src/api/firestore/online-orders';

// ----------------------------------------------------------------------

const preloadedUrls = new Set<string>();

function addValidUrl(target: string[], seen: Set<string>, raw?: string | null) {
  const url = typeof raw === 'string' ? raw.trim() : '';
  if (!url || seen.has(url)) return;
  seen.add(url);
  target.push(url);
}

export function extractPublicStoreImageUrls(store: PublicStorefront): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();

  addValidUrl(urls, seen, store.bannerUrl);
  addValidUrl(urls, seen, store.logoUrl);

  (store.products ?? []).forEach((product) => {
    addValidUrl(urls, seen, product.imageUrl);
  });

  (store.complementGroups ?? []).forEach((group) => {
    (group.options ?? []).forEach((option) => {
      addValidUrl(urls, seen, option.imageUrl);
    });
  });

  return urls;
}

export function preloadPublicStoreImages(
  store: PublicStorefront,
  options: { concurrency?: number } = {}
): void {
  if (typeof window === 'undefined' || typeof window.Image === 'undefined') return;

  const queue = extractPublicStoreImageUrls(store).filter((url) => !preloadedUrls.has(url));
  if (queue.length === 0) return;

  queue.forEach((url) => preloadedUrls.add(url));

  const maxConcurrency = Math.max(1, options.concurrency ?? 6);
  let cursor = 0;

  const runNext = () => {
    if (cursor >= queue.length) return;
    const url = queue[cursor];
    cursor += 1;

    const img = new window.Image();
    img.decoding = 'async';
    img.onload = runNext;
    img.onerror = runNext;
    img.src = url;
  };

  const workers = Math.min(maxConcurrency, queue.length);
  for (let i = 0; i < workers; i += 1) {
    runNext();
  }
}

export function resetPreloadedPublicStoreImagesForTest(): void {
  preloadedUrls.clear();
}
