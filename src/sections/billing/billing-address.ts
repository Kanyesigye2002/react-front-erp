export type BillingAddressFields = {
  name: string;
  phone: string;
  zipCode: string;
  address: string;
  addressNumber: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
};

export type ResolveBillingAddressInput = {
  billingAddressSameAsCompany?: boolean | null;
  billingAddress?: BillingAddressFields | null;
  company: Partial<BillingAddressFields> & { name?: string; phone?: string };
};

function emptyAddress(): BillingAddressFields {
  return {
    name: '',
    phone: '',
    zipCode: '',
    address: '',
    addressNumber: '',
    neighborhood: '',
    city: '',
    state: '',
  };
}

function fromPartial(src: Partial<BillingAddressFields> | null | undefined): BillingAddressFields {
  const base = emptyAddress();
  if (!src) return base;
  return {
    name: String(src.name ?? ''),
    phone: String(src.phone ?? ''),
    zipCode: String(src.zipCode ?? ''),
    address: String(src.address ?? ''),
    addressNumber: String(src.addressNumber ?? ''),
    complement: src.complement ? String(src.complement) : undefined,
    neighborhood: String(src.neighborhood ?? ''),
    city: String(src.city ?? ''),
    state: String(src.state ?? ''),
  };
}

export function resolveEffectiveBillingAddress(
  input: ResolveBillingAddressInput
): BillingAddressFields {
  if (input.billingAddressSameAsCompany === false) {
    return fromPartial(input.billingAddress);
  }
  return fromPartial(input.company);
}
