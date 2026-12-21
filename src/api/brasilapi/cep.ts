import { digitsOnly } from 'src/utils/br-docs';

export type BrasilCepResponse = {
  cep: string;
  state: string;
  city: string;
  neighborhood: string;
  street: string;
  timezoneName?: string;
  location?: {
    type: string;
    coordinates?: { longitude: string; latitude: string };
  };
  ibge?: { city?: string; state?: string };
};

export type CepAddressFields = {
  zipCode: string;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
};

type ViaCepResponse = {
  cep?: string;
  logradouro?: string;
  complemento?: string;
  bairro?: string;
  localidade?: string;
  uf?: string;
  ibge?: string;
  erro?: boolean | string;
};

const BRASILAPI_CEP = 'https://brasilapi.com.br/api/cep/v2';
const VIACEP_CEP = 'https://viacep.com.br/ws';

export function mapCepToAddress(data: BrasilCepResponse): CepAddressFields {
  return {
    zipCode: digitsOnly(data.cep),
    address: data.street || '',
    neighborhood: data.neighborhood || '',
    city: data.city || '',
    state: data.state || '',
  };
}

function mapViaCepToBrasil(data: ViaCepResponse, digits: string): BrasilCepResponse {
  return {
    cep: digitsOnly(data.cep || digits),
    state: data.uf || '',
    city: data.localidade || '',
    neighborhood: data.bairro || '',
    street: data.logradouro || '',
    ibge: data.ibge ? { city: data.ibge } : undefined,
  };
}

async function fetchCepFromBrasilApi(digits: string): Promise<BrasilCepResponse> {
  const res = await fetch(`${BRASILAPI_CEP}/${digits}`);
  if (!res.ok) {
    throw new Error(res.status === 404 ? 'CEP_NOT_FOUND' : `CEP_LOOKUP_FAILED:${res.status}`);
  }

  const data = (await res.json()) as BrasilCepResponse & {
    type?: string;
    message?: string;
  };

  // BrasilAPI sometimes returns an error payload with HTTP 200/4xx body shape.
  if (data?.type === 'service_error' || data?.type === 'validation_error' || !data?.state) {
    throw new Error('CEP_LOOKUP_FAILED:brasilapi');
  }

  return data;
}

async function fetchCepFromViaCep(digits: string): Promise<BrasilCepResponse> {
  const res = await fetch(`${VIACEP_CEP}/${digits}/json/`);
  if (!res.ok) {
    throw new Error(res.status === 404 ? 'CEP_NOT_FOUND' : `CEP_LOOKUP_FAILED:${res.status}`);
  }

  const data = (await res.json()) as ViaCepResponse;
  if (data.erro === true || data.erro === 'true' || !data.uf) {
    throw new Error('CEP_NOT_FOUND');
  }

  return mapViaCepToBrasil(data, digits);
}

/**
 * CEP lookup: BrasilAPI first, ViaCEP fallback when BrasilAPI fails
 * (network, CepPromiseError, 4xx/5xx). All ERP/public CEP fields use this.
 */
export async function fetchCep(cep: string): Promise<BrasilCepResponse> {
  const digits = digitsOnly(cep);
  if (digits.length !== 8) {
    throw new Error('CEP must have 8 digits');
  }

  try {
    return await fetchCepFromBrasilApi(digits);
  } catch {
    return fetchCepFromViaCep(digits);
  }
}
