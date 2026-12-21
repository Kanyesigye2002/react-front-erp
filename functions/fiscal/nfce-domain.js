function hasText(value) {
  return Boolean(value && String(value).trim());
}

function isValidOrigin(origin) {
  return typeof origin === 'number' && Number.isInteger(origin) && origin >= 0 && origin <= 8;
}

function missingProductFields(product) {
  const missing = [];
  if (!hasText(product.ncm)) missing.push('NCM');
  if (!isValidOrigin(product.origin)) missing.push('Origem');
  if (!hasText(product.cstOrCsosn)) missing.push('CST/CSOSN');
  return missing;
}

function productReady(product) {
  return missingProductFields(product).length === 0;
}

function canEmitNfce(enterprise, products) {
  if (!enterprise.nfceEnabled) {
    return {
      ok: false,
      code: 'missing_fiscal_config',
      message: 'NFC-e is disabled for this enterprise',
    };
  }

  if (!enterprise.hasIssuerCredentials) {
    const missingList = Array.isArray(enterprise.missingIssuerCredentials)
      ? enterprise.missingIssuerCredentials
      : [];
    const providerLabel = enterprise.fiscalIssuerProvider || 'sefaz-direct';
    const message = missingList.length
      ? `Credenciais fiscais (${providerLabel}) incompletas: falta ${missingList.join(', ')}`
      : 'Fiscal issuer credentials are missing';
    return {
      ok: false,
      code: 'missing_fiscal_config',
      message,
    };
  }

  if (!enterprise.taxRegime || !hasText(enterprise.nfceSeries) || !enterprise.nfceEnvironment) {
    return {
      ok: false,
      code: 'missing_fiscal_config',
      message: 'Fiscal enterprise settings are incomplete',
    };
  }

  if (!products.length) {
    return {
      ok: false,
      code: 'missing_fiscal_product_data',
      message: 'A venda não possui produtos vinculados com cadastro fiscal',
    };
  }

  const invalidDetails = products
    .map((p) => {
      const missing = missingProductFields(p);
      if (!missing.length) return null;
      const label = hasText(p.name) ? String(p.name).trim() : hasText(p.id) ? String(p.id) : 'Produto';
      return `${label} (falta ${missing.join(', ')})`;
    })
    .filter(Boolean);

  if (invalidDetails.length) {
    const preview = invalidDetails.slice(0, 5).join('; ');
    const extra = invalidDetails.length > 5 ? ` (+${invalidDetails.length - 5} outro(s))` : '';
    return {
      ok: false,
      code: 'missing_fiscal_product_data',
      message: `Produtos sem dados fiscais obrigatórios: ${preview}${extra}`,
    };
  }

  return { ok: true };
}

function nextNfceStatus(current, event) {
  if (event === 'enqueue') {
    if (current === 'none' || current === 'error' || current === 'pending') return 'pending';
    return current;
  }

  if (event === 'authorize') {
    if (current === 'pending') return 'authorized';
    return current;
  }

  if (event === 'fail') {
    if (current === 'pending') return 'error';
    return current;
  }

  if (event === 'retry') {
    if (current === 'error' || current === 'pending') return 'pending';
    return current;
  }

  if (event === 'cancel') {
    if (current === 'authorized') return 'cancelled';
    return current;
  }

  return current;
}

module.exports = { canEmitNfce, nextNfceStatus };
