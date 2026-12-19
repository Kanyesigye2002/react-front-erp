import type {
  PublicStorefront,
  OnlinePayOnDeliveryMethod,
} from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import { alpha } from '@mui/material/styles';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';
import InputAdornment from '@mui/material/InputAdornment';

import { fCurrency } from 'src/utils/format-number';

import { varAlpha } from 'src/theme/styles';

import { PaymentMethodIcon, PaymentBrandLogos } from 'src/components/payment-method-icon';

import { PAYMENT_METHOD_CONFIG } from '../public-store-helpers';

// ----------------------------------------------------------------------

export type CheckoutStepPaymentProps = {
  store: PublicStorefront;
  isTableMode?: boolean;
  paymentChannel: 'online' | 'on_delivery';
  paymentMethod: OnlinePayOnDeliveryMethod;
  onSelectPayment: (channel: 'online' | 'on_delivery', method: OnlinePayOnDeliveryMethod) => void;
  cashChangeFor: string;
  onChangeCashChangeFor: (v: string) => void;
  total: number;
};

function parseCashChange(raw: string): number {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function CheckoutStepPayment({
  store,
  isTableMode = false,
  paymentChannel,
  paymentMethod,
  onSelectPayment,
  cashChangeFor,
  onChangeCashChangeFor,
  total,
}: CheckoutStepPaymentProps) {
  const hasOnlinePix = Boolean(!isTableMode && store.acceptOnlinePix && store.pixKey);
  const onDeliveryMethods = store.paymentMethodsOnDelivery ?? [];

  const parsedChange = parseCashChange(cashChangeFor);
  const isCashSelected = paymentChannel === 'on_delivery' && paymentMethod === 'cash';
  const isChangeTooLow = isCashSelected && parsedChange > 0 && parsedChange < total;

  const renderRadioCard = ({
    key,
    channel,
    method,
    subtitleOverride,
    badgeText,
  }: {
    key: string;
    channel: 'online' | 'on_delivery';
    method: OnlinePayOnDeliveryMethod;
    subtitleOverride?: string;
    badgeText?: string;
  }) => {
    const cfg = PAYMENT_METHOD_CONFIG[method] || PAYMENT_METHOD_CONFIG.cash;
    const isSelected = paymentChannel === channel && paymentMethod === method;

    return (
      <ButtonBase
        key={key}
        onClick={() => onSelectPayment(channel, method)}
        sx={{
          width: '100%',
          p: 1.75,
          borderRadius: 1.5,
          textAlign: 'left',
          justifyContent: 'flex-start',
          border: (theme) =>
            `1.5px solid ${
              isSelected
                ? theme.vars.palette.primary.main
                : varAlpha(theme.vars.palette.grey['500Channel'], 0.2)
            }`,
          bgcolor: (theme) =>
            isSelected
              ? varAlpha(theme.vars.palette.primary.mainChannel, 0.06)
              : 'background.paper',
          transition: 'all 0.15s ease',
        }}
      >
        <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%' }}>
          <Avatar
            sx={{
              width: 40,
              height: 40,
              bgcolor: alpha(cfg.color, 0.12),
              color: cfg.color,
              flexShrink: 0,
            }}
          >
            <PaymentMethodIcon method={method} size={24} />
          </Avatar>

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                {cfg.label}
              </Typography>

              {badgeText && (
                <Box
                  component="span"
                  sx={{
                    px: 0.75,
                    py: 0.2,
                    borderRadius: 0.75,
                    bgcolor: (theme) => varAlpha(theme.vars.palette.success.mainChannel, 0.14),
                    color: 'success.dark',
                    typography: 'caption',
                    fontWeight: 700,
                    fontSize: 10.5,
                  }}
                >
                  {badgeText}
                </Box>
              )}

              <PaymentBrandLogos method={method} size={20} />
            </Stack>

            <Typography variant="caption" color="text.secondary">
              {subtitleOverride || cfg.desc}
            </Typography>
          </Box>

          {/* Radio circle */}
          <Box
            sx={{
              width: 20,
              height: 20,
              borderRadius: '50%',
              flexShrink: 0,
              border: (theme) =>
                `2px solid ${
                  isSelected
                    ? theme.vars.palette.primary.main
                    : varAlpha(theme.vars.palette.grey['500Channel'], 0.4)
                }`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {isSelected && (
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  bgcolor: 'primary.main',
                }}
              />
            )}
          </Box>
        </Stack>
      </ButtonBase>
    );
  };

  return (
    <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 2 }}>
        Escolha a forma de pagamento
      </Typography>

      <Stack spacing={2.5}>
        {hasOnlinePix && (
          <Stack spacing={1.25}>
            <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700 }}>
              Pagamento Online
            </Typography>
            {renderRadioCard({
              key: 'online-pix',
              channel: 'online',
              method: 'pix',
              subtitleOverride:
                'Gera QR Code e Copia e Cola agora — aguarda confirmação da loja',
              badgeText: 'Online',
            })}
          </Stack>
        )}

        {onDeliveryMethods.length > 0 && (
          <Stack spacing={1.25}>
            <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700 }}>
              Pagar na entrega / retirada
            </Typography>
            {onDeliveryMethods.map((method) =>
              renderRadioCard({
                key: `on-delivery-${method}`,
                channel: 'on_delivery',
                method,
              })
            )}
          </Stack>
        )}

        {isCashSelected && (
          <TextField
            fullWidth
            type="number"
            label="Troco para quanto? (opcional)"
            placeholder="Ex: 50.00"
            value={cashChangeFor}
            onChange={(e) => onChangeCashChangeFor(e.target.value)}
            error={isChangeTooLow}
            helperText={
              isChangeTooLow
                ? `Informe um valor igual ou superior ao total do pedido (${fCurrency(total)}).`
                : 'Deixe em branco caso não precise de troco.'
            }
            InputProps={{
              startAdornment: <InputAdornment position="start">R$</InputAdornment>,
            }}
          />
        )}
      </Stack>
    </Card>
  );
}
