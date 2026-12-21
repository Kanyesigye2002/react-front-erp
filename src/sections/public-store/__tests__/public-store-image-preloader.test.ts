import type { PublicStorefront } from 'src/api/firestore/online-orders';

import { it, expect, describe } from 'vitest';

import { extractPublicStoreImageUrls } from '../public-store-image-preloader';

// ----------------------------------------------------------------------

function makeStore(partial: Partial<PublicStorefront> = {}): PublicStorefront {
  return {
    storeName: 'Super Açaí',
    isOpen: true,
    acceptDelivery: true,
    acceptPickup: true,
    deliveryFee: 5,
    minOrderAmount: 10,
    estimatedMinutes: 30,
    acceptOnlinePix: true,
    paymentMethodsOnDelivery: ['pix', 'cash'],
    products: [],
    ...partial,
  };
}

describe('extractPublicStoreImageUrls', () => {
  it('extrai e deduplica URLs na ordem de prioridade (banner, logo, produtos, complementos)', () => {
    const store = makeStore({
      bannerUrl: 'https://cdn.test/banner.jpg',
      logoUrl: 'https://cdn.test/logo.png',
      products: [
        {
          id: 'p1',
          name: 'Açaí 500ml',
          salePrice: 20,
          imageUrl: 'https://cdn.test/p1.jpg',
        },
        {
          id: 'p2',
          name: 'Açaí 300ml',
          salePrice: 15,
          imageUrl: '   ',
        },
      ],
      complementGroups: [
        {
          id: 'g1',
          name: 'Frutas',
          active: true,
          required: false,
          allowMultiple: true,
          minSelections: 0,
          maxSelections: 2,
          allowRepeat: false,
          pricingMode: 'per_option',
          uniformPrice: 0,
          productIds: ['p1'],
          sortOrder: 0,
          options: [
            {
              id: 'o1',
              name: 'Morango',
              price: 3,
              active: true,
              imageUrl: 'https://cdn.test/o1.jpg',
            },
            {
              id: 'o2',
              name: 'Duplicada',
              price: 0,
              active: true,
              imageUrl: 'https://cdn.test/p1.jpg',
            },
            { id: 'o3', name: 'Sem foto', price: 0, active: true },
          ],
        },
      ],
    });

    expect(extractPublicStoreImageUrls(store)).toEqual([
      'https://cdn.test/banner.jpg',
      'https://cdn.test/logo.png',
      'https://cdn.test/p1.jpg',
      'https://cdn.test/o1.jpg',
    ]);
  });
});
