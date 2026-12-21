import { it, expect, describe } from 'vitest';

import { resolveEffectiveBillingAddress } from './billing-address';

describe('resolveEffectiveBillingAddress', () => {
  const company = {
    name: 'Empresa X',
    phone: '11999990000',
    zipCode: '01310100',
    address: 'Av Paulista',
    addressNumber: '1000',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  };

  const billingOnly = {
    name: 'Financeiro',
    phone: '11988887777',
    zipCode: '20040020',
    address: 'Rua da Assembleia',
    addressNumber: '10',
    neighborhood: 'Centro',
    city: 'Rio de Janeiro',
    state: 'RJ',
  };

  it('uses company when flag is true', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: true,
        billingAddress: billingOnly,
        company,
      })
    ).toMatchObject({ address: 'Av Paulista', city: 'São Paulo' });
  });

  it('uses company when flag is undefined', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: undefined,
        billingAddress: billingOnly,
        company,
      }).city
    ).toBe('São Paulo');
  });

  it('uses billingAddress when flag is false', () => {
    expect(
      resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: false,
        billingAddress: billingOnly,
        company,
      })
    ).toMatchObject({ address: 'Rua da Assembleia', city: 'Rio de Janeiro' });
  });

  it('returns empty strings when flag false and billing missing', () => {
    const result = resolveEffectiveBillingAddress({
      billingAddressSameAsCompany: false,
      billingAddress: null,
      company,
    });
    expect(result.address).toBe('');
    expect(result.city).toBe('');
  });
});
