import type { Enterprise } from 'src/api/firestore/platform';
import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { QRCodeSVG } from 'qrcode.react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

import { fDateTime } from 'src/utils/format-time';
import { formatPhoneBr } from 'src/utils/br-docs';

import type {
  OrderTicketConfig,
  OrderTicketSectionId,
  OrderTicketProfileKey,
} from './order-ticket-config';

// ----------------------------------------------------------------------

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
};

function formatBrl(value: number): string {
  return Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function resolveOrderTypeHeading(order: OnlineOrder): string {
  if (order.deliveryType === 'table') {
    return `MESA ${order.tableNumber || '-'}`;
  }
  if (order.deliveryType === 'pickup') {
    return 'RETIRADA';
  }
  return 'ENTREGA';
}

function resolveFulfillmentTypeLine(order: OnlineOrder): string {
  if (order.deliveryType === 'table') {
    return `Tipo: CONSUMO NA MESA ${order.tableNumber || '-'}`;
  }
  if (order.deliveryType === 'pickup') {
    return 'Tipo: RETIRADA NO LOCAL';
  }
  return 'Entrega feita pelo restaurante';
}

function resolvePaymentBanner(order: OnlineOrder): { title: string; subtitle: string } {
  if (order.deliveryType === 'table') {
    return { title: 'COBRAR NA COMANDA', subtitle: '' };
  }
  if (order.paymentChannel === 'online' && order.paymentStatus === 'confirmed') {
    return { title: 'PAGO ONLINE', subtitle: '(NÃO cobrar na entrega)' };
  }
  if (order.paymentChannel === 'online' && order.paymentStatus === 'awaiting_confirmation') {
    return { title: 'PIX ONLINE', subtitle: 'AGUARDANDO CONFIRMAÇÃO' };
  }
  const title =
    order.deliveryType === 'pickup' ? 'COBRAR NA RETIRADA' : 'COBRAR NA ENTREGA';
  return { title, subtitle: `Cobrar: R$ ${formatBrl(order.total)}` };
}

function resolveQrUrl(
  order: OnlineOrder,
  enterprise: Enterprise | null | undefined,
  mode: 'tracking' | 'maps'
): { url: string; caption: string } | null {
  if (mode === 'maps') {
    if (order.deliveryType !== 'delivery' || !order.customerAddress?.trim()) return null;
    return {
      url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        order.customerAddress.trim()
      )}`,
      caption: 'QR Rota do Entregador (Google Maps)',
    };
  }

  const slug = enterprise?.onlineStore?.slug;
  if (!slug) return null;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    url: `${origin}/p/${slug}/pedido/${order.id}`,
    caption: 'Acompanhe o pedido pelo QR Code',
  };
}

// ----------------------------------------------------------------------

type Props = {
  order: OnlineOrder;
  enterprise?: Enterprise | null;
  config: OrderTicketConfig;
  profile: OrderTicketProfileKey;
  printedAt?: Date;
};

export function OrderTicketRenderer({
  order,
  enterprise,
  config,
  profile,
  printedAt,
}: Props) {
  const is58 = config.paperWidth === '58mm';
  const isBold = config.fontWeight === 'bold';
  const inverted = config.highlightInverted;
  const profileCfg = config.profiles[profile];
  const { sections, sectionOrder } = profileCfg;

  const baseFontSize = is58 ? 10 : 11.5;
  const smallFontSize = is58 ? 9 : 10;
  const titleFontSize = is58 ? 14 : 17;
  const codeFontSize = is58 ? 20 : 24;
  const ticketWidth = is58 ? 220 : 302;
  const weight = isBold ? 700 : 500;
  const headingWeight = 800;

  const totalItemsQty = order.items.reduce((acc, item) => acc + Number(item.qty || 0), 0);
  const estimatedMinutes = enterprise?.onlineStore?.estimatedMinutes || 35;
  const storeName = enterprise?.name || 'Sua Loja';
  const printedDate = printedAt || new Date();

  const dashedDivider = (
    <Box
      sx={{
        borderTop: '1px dashed #000',
        my: 0.75,
        width: '100%',
      }}
    />
  );

  const invertedBoxSx = inverted
    ? {
        bgcolor: '#000',
        color: '#fff',
        px: 1,
        py: 0.4,
        textAlign: 'center' as const,
        fontWeight: 800,
        letterSpacing: 0.6,
        WebkitPrintColorAdjust: 'exact' as const,
        printColorAdjust: 'exact' as const,
      }
    : {
        border: '2px solid #000',
        color: '#000',
        px: 1,
        py: 0.4,
        textAlign: 'center' as const,
        fontWeight: 800,
        letterSpacing: 0.6,
      };

  const renderSection = (sectionId: OrderTicketSectionId) => {
    switch (sectionId) {
      case 'header': {
        const s = sections.header;
        if (!s.enabled) return null;
        const typeHeading = resolveOrderTypeHeading(order);
        const isTable = order.deliveryType === 'table';

        return (
          <Box key="header">
            {s.showNonFiscalBanner && (
              <Box
                sx={{
                  bgcolor: profile === 'kitchen' ? '#000' : '#f5ebd1',
                  color: profile === 'kitchen' ? '#fff' : '#000',
                  textAlign: 'center',
                  py: 0.35,
                  px: 0.5,
                  fontSize: smallFontSize,
                  fontWeight: 800,
                  letterSpacing: 0.8,
                  mb: 0.5,
                  WebkitPrintColorAdjust: 'exact',
                  printColorAdjust: 'exact',
                }}
              >
                {profile === 'kitchen' ? 'VIA COZINHA — NÃO FISCAL' : 'CUPOM NÃO FISCAL'}
              </Box>
            )}

            {s.showStoreName && (
              <Typography
                sx={{
                  textAlign: 'center',
                  fontSize: baseFontSize + 1,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                  lineHeight: 1.25,
                }}
              >
                {storeName}
              </Typography>
            )}

            {dashedDivider}

            {s.showOrderTypeBadge && !isTable && (
              <Typography
                sx={{
                  textAlign: 'center',
                  fontSize: titleFontSize,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                  letterSpacing: 1,
                  lineHeight: 1.2,
                  mb: 0.5,
                }}
              >
                {typeHeading}
              </Typography>
            )}

            {s.showCodeBadge && (
              <Box
                sx={{
                  ...invertedBoxSx,
                  fontSize: codeFontSize,
                  lineHeight: 1.15,
                  py: 0.6,
                  my: 0.5,
                }}
              >
                {isTable && s.showOrderTypeBadge ? typeHeading : order.code}
              </Box>
            )}

            {isTable && s.showCodeBadge && (
              <Typography
                sx={{
                  textAlign: 'center',
                  fontSize: baseFontSize,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                }}
              >
                {order.code}
              </Typography>
            )}

            {s.showWaiterInfo && order.waiterName && (
              <Typography
                sx={{
                  textAlign: 'center',
                  fontSize: smallFontSize,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                  mt: 0.25,
                }}
              >
                Lançado por: {order.waiterName}
              </Typography>
            )}

            {s.showCreatedAt && (
              <Stack
                direction="row"
                justifyContent="space-between"
                sx={{ fontSize: smallFontSize, fontWeight: weight, mt: 0.6 }}
              >
                <span>Criado em:</span>
                <span>{fDateTime(order.createdAt)}</span>
              </Stack>
            )}

            {dashedDivider}
          </Box>
        );
      }

      case 'customer': {
        const s = sections.customer;
        if (!s.enabled) return null;
        const hasName = s.showName && Boolean(order.customerName);
        const hasPhone = s.showPhone && Boolean(order.customerPhone);
        if (!hasName && !hasPhone) return null;

        return (
          <Box key="customer">
            {hasName && (
              <Typography
                sx={{
                  fontSize: baseFontSize + 2,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                  lineHeight: 1.25,
                }}
              >
                Cliente: {order.customerName}
              </Typography>
            )}
            {hasPhone && (
              <Typography
                sx={{
                  fontSize: smallFontSize,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                  mt: 0.2,
                }}
              >
                Telefone: {formatPhoneBr(order.customerPhone) || order.customerPhone}
              </Typography>
            )}
            {dashedDivider}
          </Box>
        );
      }

      case 'fulfillment': {
        const s = sections.fulfillment;
        if (!s.enabled) return null;
        const showAddr = s.showAddress && order.deliveryType === 'delivery' && order.customerAddress;
        const showTable = s.showTableNumber && order.deliveryType === 'table' && order.tableNumber;
        if (!s.showType && !showAddr && !s.showEstimate && !showTable) return null;

        return (
          <Box key="fulfillment">
            {s.showType && (
              <Typography
                sx={{
                  fontSize: baseFontSize,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                  mb: showAddr ? 0.4 : 0.15,
                }}
              >
                {resolveFulfillmentTypeLine(order)}
              </Typography>
            )}

            {showTable && !s.showType && (
              <Typography
                sx={{
                  fontSize: baseFontSize + 1,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                }}
              >
                Mesa: {order.tableNumber}
              </Typography>
            )}

            {showAddr && (
              <Typography
                sx={{
                  fontSize: baseFontSize + 0.5,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                  lineHeight: 1.35,
                  mb: 0.3,
                  wordBreak: 'break-word',
                }}
              >
                {order.customerAddress}
              </Typography>
            )}

            {s.showEstimate && (
              <Typography
                sx={{
                  fontSize: smallFontSize,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                }}
              >
                {order.scheduledFor
                  ? `Agendado para: ${fDateTime(order.scheduledFor)}`
                  : `Previsão: ~${estimatedMinutes} min`}
              </Typography>
            )}

            {dashedDivider}
          </Box>
        );
      }

      case 'items': {
        const s = sections.items;
        if (!s.enabled) return null;

        return (
          <Box key="items">
            <Stack
              direction="row"
              justifyContent="space-between"
              sx={{
                fontSize: smallFontSize,
                fontWeight: headingWeight,
                borderBottom: '1px dashed #000',
                pb: 0.35,
                mb: 0.5,
              }}
            >
              <span>Qt. Descrição</span>
              {s.showUnitPrices && <span>Valor</span>}
            </Stack>

            <Stack spacing={0.75}>
              {order.items.map((item, idx) => (
                <Box key={`${item.productId}-${idx}`}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={0.5}>
                    <Typography
                      sx={{
                        fontSize: baseFontSize + 1,
                        fontWeight: headingWeight,
                        fontFamily: 'inherit',
                        lineHeight: 1.25,
                        flex: 1,
                      }}
                    >
                      {item.qty}x {item.productName}
                    </Typography>
                    {s.showUnitPrices && (
                      <Typography
                        sx={{
                          fontSize: baseFontSize + 0.5,
                          fontWeight: headingWeight,
                          fontFamily: 'inherit',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {formatBrl(item.lineTotal)}
                      </Typography>
                    )}
                  </Stack>

                  {s.showComplements &&
                    Array.isArray(item.complements) &&
                    item.complements.length > 0 && (
                      <Stack spacing={0.15} sx={{ pl: 1.5, mt: 0.2 }}>
                        {item.complements.map((comp, cIdx) => (
                          <Stack
                            key={`${comp.optionId}-${cIdx}`}
                            direction="row"
                            justifyContent="space-between"
                            spacing={0.5}
                            sx={{ fontSize: baseFontSize - 0.5, fontWeight: weight }}
                          >
                            <span>
                              {comp.qty}x {comp.optionName}
                            </span>
                            {s.showUnitPrices && (
                              <span>{formatBrl(Number(comp.unitPrice || 0) * Number(comp.qty || 1))}</span>
                            )}
                          </Stack>
                        ))}
                      </Stack>
                    )}

                  {s.showItemNotes && item.notes?.trim() && (
                    <Box
                      sx={{
                        ...invertedBoxSx,
                        fontSize: smallFontSize,
                        mt: 0.35,
                        py: 0.25,
                        px: 0.75,
                        mx: 1,
                      }}
                    >
                      Obs.: {item.notes.trim()}
                    </Box>
                  )}
                </Box>
              ))}
            </Stack>

            {s.showItemCount && (
              <>
                {dashedDivider}
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  sx={{ fontSize: smallFontSize, fontWeight: weight }}
                >
                  <span>Quantidade de itens:</span>
                  <span>{totalItemsQty}</span>
                </Stack>
              </>
            )}

            {s.showOrderNotes && order.notes?.trim() && (
              <Box sx={{ mt: 0.75 }}>
                <Box sx={{ ...invertedBoxSx, fontSize: smallFontSize, py: 0.25, mb: 0.35 }}>
                  OBSERVAÇÕES DO PEDIDO
                </Box>
                <Typography
                  sx={{
                    fontSize: baseFontSize,
                    fontWeight: headingWeight,
                    fontFamily: 'inherit',
                    lineHeight: 1.3,
                    wordBreak: 'break-word',
                  }}
                >
                  {order.notes.trim()}
                </Typography>
              </Box>
            )}

            {dashedDivider}
          </Box>
        );
      }

      case 'totals': {
        const s = sections.totals;
        if (!s.enabled) return null;
        if (!s.showSubtotal && !s.showDeliveryFee && !s.showTotal) return null;

        return (
          <Box key="totals">
            <Stack spacing={0.25}>
              {s.showSubtotal && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  sx={{ fontSize: smallFontSize, fontWeight: weight }}
                >
                  <span>Total dos itens (=)</span>
                  <span>{formatBrl(order.subtotal)}</span>
                </Stack>
              )}

              {s.showDeliveryFee && Number(order.deliveryFee || 0) > 0 && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  sx={{ fontSize: baseFontSize, fontWeight: weight }}
                >
                  <span>Valor da entrega (+)</span>
                  <span>{formatBrl(order.deliveryFee)}</span>
                </Stack>
              )}

              {s.showTotal && (
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  sx={{ fontSize: baseFontSize + 1.5, fontWeight: headingWeight, pt: 0.25 }}
                >
                  <span>TOTAL (=)</span>
                  <span>{formatBrl(order.total)}</span>
                </Stack>
              )}
            </Stack>
            {dashedDivider}
          </Box>
        );
      }

      case 'payment': {
        const s = sections.payment;
        if (!s.enabled) return null;
        const banner = resolvePaymentBanner(order);
        const methodLabel = PAYMENT_METHOD_LABELS[order.paymentMethod] || order.paymentMethod;

        return (
          <Box key="payment">
            {s.showMethod && (
              <Stack
                direction="row"
                justifyContent="space-between"
                sx={{ fontSize: smallFontSize, fontWeight: weight, mb: 0.5 }}
              >
                <span>Forma de pagamento:</span>
                <span>{methodLabel}</span>
              </Stack>
            )}

            {s.showPaymentStatusBanner && (
              <Box sx={{ mt: 0.4, mb: 0.35 }}>
                <Box sx={{ ...invertedBoxSx, fontSize: baseFontSize + 1.5, py: 0.45 }}>
                  {banner.title}
                </Box>
                {banner.subtitle && (
                  <Typography
                    sx={{
                      textAlign: 'center',
                      fontSize:
                        banner.title.startsWith('COBRAR') ? baseFontSize + 2 : smallFontSize,
                      fontWeight: headingWeight,
                      fontFamily: 'inherit',
                      mt: 0.3,
                    }}
                  >
                    {banner.subtitle}
                  </Typography>
                )}
              </Box>
            )}

            {dashedDivider}
          </Box>
        );
      }

      case 'footer': {
        const s = sections.footer;
        if (!s.enabled) return null;
        const footerMsg = s.customMessage?.trim() || enterprise?.receiptFooterMessage?.trim() || '';
        const promoText = s.showWhatsappPromo ? s.whatsappPromoText?.trim() : '';

        return (
          <Box key="footer" sx={{ textAlign: 'center', pt: 0.25 }}>
            {footerMsg && (
              <Typography
                sx={{
                  fontSize: smallFontSize,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                  mb: 0.35,
                  whiteSpace: 'pre-line',
                }}
              >
                {footerMsg}
              </Typography>
            )}
            {promoText && (
              <Typography
                sx={{
                  fontSize: smallFontSize,
                  fontWeight: headingWeight,
                  fontFamily: 'inherit',
                  mb: 0.35,
                }}
              >
                {promoText}
              </Typography>
            )}
            {s.showPrintedAt && (
              <Typography
                sx={{
                  fontSize: smallFontSize - 0.5,
                  fontWeight: weight,
                  fontFamily: 'inherit',
                }}
              >
                Impresso em: {fDateTime(printedDate)}
              </Typography>
            )}
          </Box>
        );
      }

      case 'qr': {
        const s = sections.qr;
        if (!s.enabled) return null;
        const qrData = resolveQrUrl(order, enterprise, s.qrMode);
        if (!qrData) return null;

        return (
          <Box key="qr" sx={{ textAlign: 'center', pt: 0.75 }}>
            {dashedDivider}
            <Box sx={{ display: 'inline-block', p: 0.5, bgcolor: '#fff' }}>
              <QRCodeSVG value={qrData.url} size={is58 ? 96 : 116} level="M" />
            </Box>
            <Typography
              sx={{
                fontSize: smallFontSize - 0.5,
                fontWeight: weight,
                fontFamily: 'inherit',
                mt: 0.35,
              }}
            >
              {qrData.caption}
            </Typography>
          </Box>
        );
      }

      default:
        return null;
    }
  };

  return (
    <Box
      sx={{
        width: ticketWidth,
        maxWidth: '100%',
        mx: 'auto',
        bgcolor: '#fff',
        color: '#000',
        p: is58 ? 1 : 1.5,
        fontFamily: '"Courier New", Courier, monospace',
        fontSize: baseFontSize,
        fontWeight: weight,
        lineHeight: 1.3,
        boxSizing: 'border-box',
        border: '1px solid rgba(0,0,0,0.12)',
        '@media print': {
          border: 'none',
          width: is58 ? '58mm' : '80mm',
          p: '2mm',
          mx: 0,
        },
      }}
    >
      {sectionOrder.map((secId) => renderSection(secId))}
    </Box>
  );
}
