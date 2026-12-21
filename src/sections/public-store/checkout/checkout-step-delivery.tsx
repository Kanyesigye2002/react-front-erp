import type { PublicStorefront } from 'src/api/firestore/online-orders';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';
import InputAdornment from '@mui/material/InputAdornment';
import CircularProgress from '@mui/material/CircularProgress';

import { fCurrency } from 'src/utils/format-number';
import { formatCep, formatPhoneBr } from 'src/utils/br-docs';

import { varAlpha } from 'src/theme/styles';

import { Iconify } from 'src/components/iconify';

import type { SavedCustomerAddress } from '../public-customer-profile';
import type {
  CheckoutFormErrors,
  SchedulingTimeSlot,
  SchedulingDayOption,
} from '../public-store-validation';

// ----------------------------------------------------------------------

export type CheckoutStepDeliveryProps = {
  store: PublicStorefront;
  isVerifiedCustomer: boolean;
  showCustomerInfo?: boolean;
  customerName: string;
  customerPhone: string;
  lookingUpCustomer: boolean;
  formErrors: CheckoutFormErrors;
  onChangeCustomerName: (v: string) => void;
  onChangeCustomerPhone: (v: string) => void;
  deliveryType: 'pickup' | 'delivery';
  onChangeDeliveryType: (v: 'pickup' | 'delivery') => void;
  savedAddresses: SavedCustomerAddress[];
  selectedAddressId?: string;
  onSelectAddress: (addr: SavedCustomerAddress) => void;
  onOpenAddAddress: () => void;
  onEditAddress: (addr: SavedCustomerAddress) => void;
  onDeleteAddress: (addrId: string) => void;
  deliveryFee: number;
  deliveryOutOfArea: boolean;
  deliveryAreaMessage?: string;
  geocodingAddress: boolean;
  scheduleMode: 'now' | 'scheduled';
  onChangeScheduleMode: (v: 'now' | 'scheduled') => void;
  scheduledDateKey: string;
  onChangeScheduledDateKey: (v: string) => void;
  scheduledFor: string;
  onChangeScheduledFor: (v: string) => void;
  schedulingDays: SchedulingDayOption[];
  schedulingSlots: SchedulingTimeSlot[];
  schedulingError?: string | null;
};

function formatStorePickupAddress(store: PublicStorefront): string {
  const addr = store.address;
  if (!addr) return '';
  return [
    [addr.street, addr.number ? `nº ${addr.number}` : ''].filter(Boolean).join(', '),
    addr.neighborhood,
    [addr.city, addr.state].filter(Boolean).join(' - '),
    addr.zipCode ? `CEP: ${formatCep(addr.zipCode)}` : '',
  ]
    .filter(Boolean)
    .join(' • ');
}

export function CheckoutStepDelivery({
  store,
  isVerifiedCustomer,
  showCustomerInfo = false,
  customerName,
  customerPhone,
  lookingUpCustomer,
  formErrors,
  onChangeCustomerName,
  onChangeCustomerPhone,
  deliveryType,
  onChangeDeliveryType,
  savedAddresses,
  selectedAddressId,
  onSelectAddress,
  onOpenAddAddress,
  onEditAddress,
  onDeleteAddress,
  deliveryFee,
  deliveryOutOfArea,
  deliveryAreaMessage,
  geocodingAddress,
  scheduleMode,
  onChangeScheduleMode,
  scheduledDateKey,
  onChangeScheduledDateKey,
  scheduledFor,
  onChangeScheduledFor,
  schedulingDays,
  schedulingSlots,
  schedulingError,
}: CheckoutStepDeliveryProps) {
  const bothModesEnabled = store.acceptDelivery && store.acceptPickup;
  const storePickupAddress = formatStorePickupAddress(store);
  const needsCustomerName = !customerName.trim() || Boolean(formErrors.customerName);
  const [keepCustomerInfoOpen, setKeepCustomerInfoOpen] = useState(() => needsCustomerName);

  useEffect(() => {
    if (needsCustomerName) {
      setKeepCustomerInfoOpen(true);
    }
  }, [needsCustomerName]);

  const shouldShowCustomerInfo =
    showCustomerInfo || !isVerifiedCustomer || needsCustomerName || keepCustomerInfoOpen;

  return (
    <Stack spacing={2.5}>
      {/* Identificação do cliente (quando não verificado, sem nome ou em edição) */}
      {shouldShowCustomerInfo && (
        <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Suas informações
          </Typography>

          <Stack spacing={2}>
            <TextField
              fullWidth
              label="WhatsApp / Telefone"
              placeholder="(00) 00000-0000"
              value={customerPhone}
              onChange={(e) => onChangeCustomerPhone(formatPhoneBr(e.target.value))}
              error={Boolean(formErrors.customerPhone)}
              helperText={formErrors.customerPhone}
              inputProps={{ inputMode: 'tel', maxLength: 15 }}
              InputProps={{
                endAdornment: lookingUpCustomer ? (
                  <InputAdornment position="end">
                    <CircularProgress size={18} />
                  </InputAdornment>
                ) : undefined,
              }}
            />

            <TextField
              fullWidth
              label="Nome completo"
              placeholder="Como podemos te chamar?"
              value={customerName}
              onChange={(e) => onChangeCustomerName(e.target.value)}
              error={Boolean(formErrors.customerName)}
              helperText={formErrors.customerName}
            />
          </Stack>
        </Card>
      )}

      {/* Modalidade Entrega / Retirada */}
      {bothModesEnabled && (
        <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Como deseja receber?
          </Typography>

          <Stack direction="row" spacing={1.5}>
            {(
              [
                { value: 'delivery', label: 'Entrega', icon: 'mdi:moped' },
                { value: 'pickup', label: 'Retirada', icon: 'solar:shop-bold' },
              ] as const
            ).map((option) => {
              const isSelected = deliveryType === option.value;
              return (
                <ButtonBase
                  key={option.value}
                  onClick={() => onChangeDeliveryType(option.value)}
                  sx={{
                    flex: 1,
                    py: 1.5,
                    px: 1.5,
                    borderRadius: 1.5,
                    border: (theme) =>
                      `1.5px solid ${
                        isSelected
                          ? theme.vars.palette.primary.main
                          : varAlpha(theme.vars.palette.grey['500Channel'], 0.24)
                      }`,
                    bgcolor: (theme) =>
                      isSelected
                        ? varAlpha(theme.vars.palette.primary.mainChannel, 0.06)
                        : 'background.paper',
                    color: isSelected ? 'primary.main' : 'text.primary',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Iconify icon={option.icon} width={20} />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {option.label}
                    </Typography>
                  </Stack>
                </ButtonBase>
              );
            })}
          </Stack>
        </Card>
      )}

      {/* Endereço de entrega ou info de retirada */}
      {deliveryType === 'delivery' ? (
        <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Endereço de entrega
          </Typography>

          <Stack spacing={1.75}>
            <Button
              fullWidth
              variant="outlined"
              color="primary"
              size="large"
              startIcon={<Iconify icon="solar:map-point-bold" width={20} />}
              onClick={onOpenAddAddress}
              sx={{ borderRadius: 1.5, py: 1.25, fontWeight: 700 }}
            >
              Adicionar novo endereço
            </Button>

            {savedAddresses.length === 0 ? (
              <Box
                sx={{
                  p: 2,
                  borderRadius: 1.5,
                  textAlign: 'center',
                  bgcolor: 'background.neutral',
                  border: (theme) =>
                    `1px dashed ${varAlpha(theme.vars.palette.grey['500Channel'], 0.32)}`,
                }}
              >
                <Typography variant="body2" color="text.secondary">
                  Nenhum endereço cadastrado ainda. Toque no botão acima para informar onde
                  entregar seu pedido.
                </Typography>
              </Box>
            ) : (
              <Stack spacing={1.25}>
                {savedAddresses.map((addr) => {
                  const isSelected = addr.id === selectedAddressId;
                  return (
                    <ButtonBase
                      key={addr.id}
                      onClick={() => onSelectAddress(addr)}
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
                            ? varAlpha(theme.vars.palette.primary.mainChannel, 0.05)
                            : 'background.paper',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <Stack
                        direction="row"
                        spacing={1.5}
                        alignItems="center"
                        sx={{ width: '100%' }}
                      >
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                            {addr.street}, {addr.number}
                            {addr.complement ? ` — ${addr.complement}` : ''}
                          </Typography>
                          <Typography variant="body2" color="text.secondary" noWrap>
                            {addr.neighborhood}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" display="block">
                            {[addr.city, addr.state].filter(Boolean).join(' - ')}
                            {addr.cep ? ` • CEP ${formatCep(addr.cep)}` : ''}
                          </Typography>
                        </Box>

                        <Stack direction="row" alignItems="center" spacing={0.25} sx={{ flexShrink: 0 }}>
                          {/* Radio indicator */}
                          <Box
                            sx={{
                              width: 20,
                              height: 20,
                              borderRadius: '50%',
                              mr: 0.75,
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

                          <IconButton
                            size="small"
                            aria-label="Editar endereço"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditAddress(addr);
                            }}
                            sx={{ color: 'text.secondary' }}
                          >
                            <Iconify icon="solar:pen-outline" width={18} />
                          </IconButton>

                          <IconButton
                            size="small"
                            aria-label="Excluir endereço"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteAddress(addr.id);
                            }}
                            sx={{ color: 'error.main' }}
                          >
                            <Iconify icon="solar:trash-bin-trash-outline" width={18} />
                          </IconButton>
                        </Stack>
                      </Stack>
                    </ButtonBase>
                  );
                })}
              </Stack>
            )}

            {/* Feedback de cálculo / área de entrega */}
            {geocodingAddress && (
              <Stack direction="row" spacing={1} alignItems="center" sx={{ color: 'text.secondary' }}>
                <CircularProgress size={16} />
                <Typography variant="caption">Calculando taxa e área de entrega...</Typography>
              </Stack>
            )}

            {!geocodingAddress && deliveryOutOfArea && (
              <Alert severity="error" sx={{ borderRadius: 1.5 }}>
                {deliveryAreaMessage || 'Este endereço está fora da nossa área de entrega.'}
              </Alert>
            )}

            {!geocodingAddress && !deliveryOutOfArea && selectedAddressId && (
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                sx={{
                  px: 1.5,
                  py: 1,
                  borderRadius: 1,
                  bgcolor: (theme) => varAlpha(theme.vars.palette.success.mainChannel, 0.08),
                  color: 'success.dark',
                }}
              >
                <Iconify icon="solar:check-circle-bold" width={18} />
                <Typography variant="caption" sx={{ fontWeight: 600 }}>
                  {deliveryFee === 0
                    ? 'Entrega grátis para este endereço'
                    : `Taxa de entrega: ${fCurrency(deliveryFee)}`}
                  {deliveryAreaMessage ? ` • ${deliveryAreaMessage}` : ''}
                </Typography>
              </Stack>
            )}
          </Stack>
        </Card>
      ) : (
        <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
          <Stack direction="row" spacing={1.5} alignItems="flex-start">
            <Iconify icon="solar:shop-bold-duotone" width={24} sx={{ color: 'primary.main', mt: 0.25 }} />
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                Retirada no balcão
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>
                {storePickupAddress || `Retire seu pedido diretamente em ${store.storeName}.`}
              </Typography>
            </Box>
          </Stack>
        </Card>
      )}

      {/* Agendamento (Agora vs Agendar) */}
      <Card sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 2 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
          Quando deseja receber?
        </Typography>

        <Stack direction="row" spacing={1.5}>
          {(
            [
              {
                value: 'now',
                label: 'Agora',
                caption: `~${store.estimatedMinutes} min`,
                icon: 'solar:bolt-bold',
              },
              {
                value: 'scheduled',
                label: 'Agendar',
                caption: 'Escolher dia e hora',
                icon: 'solar:calendar-mark-bold',
              },
            ] as const
          ).map((option) => {
            const isSelected = scheduleMode === option.value;
            return (
              <ButtonBase
                key={option.value}
                onClick={() => onChangeScheduleMode(option.value)}
                sx={{
                  flex: 1,
                  p: 1.5,
                  borderRadius: 1.5,
                  textAlign: 'left',
                  justifyContent: 'flex-start',
                  border: (theme) =>
                    `1.5px solid ${
                      isSelected
                        ? theme.vars.palette.primary.main
                        : varAlpha(theme.vars.palette.grey['500Channel'], 0.24)
                    }`,
                  bgcolor: (theme) =>
                    isSelected
                      ? varAlpha(theme.vars.palette.primary.mainChannel, 0.06)
                      : 'background.paper',
                  transition: 'all 0.15s ease',
                }}
              >
                <Stack direction="row" spacing={1.25} alignItems="center">
                  <Iconify
                    icon={option.icon}
                    width={20}
                    sx={{ color: isSelected ? 'primary.main' : 'text.secondary' }}
                  />
                  <Box>
                    <Typography
                      variant="subtitle2"
                      sx={{
                        fontWeight: 700,
                        color: isSelected ? 'primary.main' : 'text.primary',
                      }}
                    >
                      {option.label}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {option.caption}
                    </Typography>
                  </Box>
                </Stack>
              </ButtonBase>
            );
          })}
        </Stack>

        {scheduleMode === 'scheduled' && (
          <Stack spacing={2} sx={{ mt: 2 }}>
            {/* Chips de dias */}
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, mb: 1, display: 'block' }}>
                Selecione o dia
              </Typography>
              <Box
                sx={{
                  display: 'flex',
                  gap: 1,
                  overflowX: 'auto',
                  pb: 0.5,
                }}
              >
                {schedulingDays.map((day) => {
                  const isSelected = day.dateKey === scheduledDateKey;
                  return (
                    <Chip
                      key={day.dateKey}
                      label={day.label}
                      clickable
                      color={isSelected ? 'primary' : 'default'}
                      variant={isSelected ? 'filled' : 'outlined'}
                      onClick={() => onChangeScheduledDateKey(day.dateKey)}
                      sx={{ fontWeight: isSelected ? 700 : 500, flexShrink: 0 }}
                    />
                  );
                })}
              </Box>
            </Box>

            {/* Slots de horário */}
            <Box>
              <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, mb: 1, display: 'block' }}>
                Selecione o horário
              </Typography>

              {schedulingSlots.length === 0 ? (
                <Alert severity="info" sx={{ borderRadius: 1.5 }}>
                  Não há horários disponíveis para esta data. Escolha outro dia.
                </Alert>
              ) : (
                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(76px, 1fr))',
                    gap: 1,
                  }}
                >
                  {schedulingSlots.map((slot) => {
                    const isSelected = slot.iso === scheduledFor;
                    return (
                      <Chip
                        key={slot.iso}
                        label={slot.label}
                        clickable
                        color={isSelected ? 'primary' : 'default'}
                        variant={isSelected ? 'filled' : 'outlined'}
                        onClick={() => onChangeScheduledFor(slot.iso)}
                        sx={{ fontWeight: isSelected ? 700 : 500 }}
                      />
                    );
                  })}
                </Box>
              )}
            </Box>

            {schedulingError && (
              <Alert severity="error" sx={{ borderRadius: 1.5 }}>
                {schedulingError}
              </Alert>
            )}
          </Stack>
        )}
      </Card>
    </Stack>
  );
}
