import type { PublicTablePendingAlert } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Drawer from '@mui/material/Drawer';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';
import CircularProgress from '@mui/material/CircularProgress';

import { useTranslate } from 'src/locales';
import { varAlpha } from 'src/theme/styles';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

import { PUBLIC_STORE_MAX_WIDTH } from './public-store-helpers';

// ----------------------------------------------------------------------

export type WaiterButtonKind = 'idle' | 'waiter_call' | 'bill_requested';

export type WaiterButtonState = {
  isActive: boolean;
  kind: WaiterButtonKind;
};

export type WaiterSheetState = {
  canCallWaiter: boolean;
  showCloseBill: boolean;
  isWaiterCallActive: boolean;
  isBillRequestActive: boolean;
};

export function getWaiterButtonState(
  activeAlert: PublicTablePendingAlert | null | undefined
): WaiterButtonState {
  if (!activeAlert) {
    return { isActive: false, kind: 'idle' };
  }
  if (
    activeAlert.type === 'bill_payment_online' ||
    activeAlert.type === 'bill_payment_table'
  ) {
    return { isActive: true, kind: 'bill_requested' };
  }
  return { isActive: true, kind: 'waiter_call' };
}

export function getWaiterSheetState(
  activeAlert: PublicTablePendingAlert | null | undefined,
  hasOrders: boolean
): WaiterSheetState {
  const isWaiterCallActive = activeAlert?.type === 'waiter_call';
  const isBillRequestActive =
    activeAlert?.type === 'bill_payment_online' || activeAlert?.type === 'bill_payment_table';

  return {
    canCallWaiter: !isWaiterCallActive,
    showCloseBill: hasOrders,
    isWaiterCallActive,
    isBillRequestActive,
  };
}

function formatAlertTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// ----------------------------------------------------------------------

type WaiterTriggerButtonProps = {
  activeAlert: PublicTablePendingAlert | null | undefined;
  onClick: () => void;
  size?: 'small' | 'medium';
  disabled?: boolean;
};

export function PublicWaiterTriggerButton({
  activeAlert,
  onClick,
  size = 'small',
  disabled = false,
}: WaiterTriggerButtonProps) {
  const { t } = useTranslate('common');
  const state = getWaiterButtonState(activeAlert);

  const label =
    state.kind === 'waiter_call'
      ? t('publicStore.waiterSheet.buttonWaiterActive')
      : state.kind === 'bill_requested'
        ? t('publicStore.waiterSheet.buttonBillActive')
        : t('publicStore.waiterSheet.buttonIdle');

  return (
    <Button
      disabled={disabled}
      variant={state.isActive ? 'contained' : 'outlined'}
      color={state.isActive ? 'warning' : 'inherit'}
      onClick={onClick}
      startIcon={
        state.isActive ? (
          <Box sx={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
            <Iconify icon="solar:bell-bing-bold" width={16} />
            <Box
              component="span"
              sx={{
                position: 'absolute',
                top: -2,
                right: -3,
                width: 7,
                height: 7,
                borderRadius: '50%',
                bgcolor: 'common.white',
                boxShadow: '0 0 0 2px currentColor',
                '@keyframes waiterPulse': {
                  '0%': { transform: 'scale(0.95)', opacity: 1 },
                  '70%': { transform: 'scale(1.45)', opacity: 0.45 },
                  '100%': { transform: 'scale(0.95)', opacity: 1 },
                },
                animation: 'waiterPulse 1.6s ease-in-out infinite',
              }}
            />
          </Box>
        ) : (
          <Iconify icon="solar:bell-bing-linear" width={16} />
        )
      }
      sx={{
        fontWeight: 700,
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </Button>
  );
}

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  tableNumber: string;
  activeAlert: PublicTablePendingAlert | null | undefined;
  hasOrders: boolean;
  callingWaiter: boolean;
  onCallWaiter: () => Promise<void> | void;
  onRequestCloseBill: () => void;
};

export function PublicWaiterActionSheet({
  open,
  onClose,
  tableNumber,
  activeAlert,
  hasOrders,
  callingWaiter,
  onCallWaiter,
  onRequestCloseBill,
}: Props) {
  const { t } = useTranslate('common');
  const sheetState = getWaiterSheetState(activeAlert, hasOrders);
  const alertTime = formatAlertTime(activeAlert?.createdAt);

  return (
    <Drawer
      anchor="bottom"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          maxWidth: PUBLIC_STORE_MAX_WIDTH,
          width: 1,
          mx: 'auto',
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          pb: 'calc(20px + env(safe-area-inset-bottom))',
          px: 2.5,
          pt: 1.25,
        },
      }}
    >
      {/* Drag handle */}
      <Box
        sx={{
          width: 40,
          height: 4,
          borderRadius: 99,
          bgcolor: 'divider',
          mx: 'auto',
          mb: 1.75,
        }}
      />

      <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>
            {t('publicStore.waiterSheet.title', { number: tableNumber })}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {t('publicStore.waiterSheet.subtitle')}
          </Typography>
        </Box>
        <IconButton onClick={onClose} size="small" aria-label={t('publicStore.cancel')}>
          <Iconify icon="mingcute:close-line" width={20} />
        </IconButton>
      </Stack>

      {activeAlert && (
        <Alert
          severity="warning"
          icon={<Iconify icon="solar:bell-bing-bold" width={20} />}
          sx={{ mb: 2, borderRadius: 1.5 }}
        >
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {sheetState.isBillRequestActive
              ? t('publicStore.waiterSheet.activeBillNotice')
              : t('publicStore.waiterSheet.activeWaiterNotice')}
            {alertTime ? ` (${alertTime})` : ''}
          </Typography>
        </Alert>
      )}

      <Stack spacing={1.5}>
        {/* Opção 1: Chamar garçom */}
        <ButtonBase
          disabled={!sheetState.canCallWaiter || callingWaiter}
          onClick={onCallWaiter}
          sx={{
            width: 1,
            p: 2,
            borderRadius: 2,
            textAlign: 'left',
            display: 'flex',
            alignItems: 'center',
            gap: 1.75,
            border: (theme) =>
              sheetState.isWaiterCallActive
                ? `1.5px solid ${theme.vars.palette.warning.main}`
                : `1px solid ${theme.vars.palette.divider}`,
            bgcolor: (theme) =>
              sheetState.isWaiterCallActive
                ? varAlpha(theme.vars.palette.warning.mainChannel, 0.08)
                : 'background.paper',
            transition: 'background-color 0.15s ease, border-color 0.15s ease',
            '&:hover': sheetState.canCallWaiter
              ? {
                  bgcolor: 'action.hover',
                  borderColor: 'text.primary',
                }
              : undefined,
          }}
        >
          <Box
            sx={{
              width: 44,
              height: 44,
              borderRadius: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              bgcolor: (theme) =>
                varAlpha(
                  sheetState.isWaiterCallActive
                    ? theme.vars.palette.warning.mainChannel
                    : theme.vars.palette.primary.mainChannel,
                  0.12
                ),
              color: sheetState.isWaiterCallActive ? 'warning.dark' : 'primary.main',
            }}
          >
            {callingWaiter ? (
              <CircularProgress size={20} color="inherit" />
            ) : (
              <Iconify icon="solar:bell-bing-bold-duotone" width={24} />
            )}
          </Box>

          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" alignItems="center" spacing={1}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {t('publicStore.waiterSheet.callWaiterTitle')}
              </Typography>
              {sheetState.isWaiterCallActive && (
                <Label color="warning" variant="soft">
                  {t('publicStore.waiterSheet.callWaiterActiveBadge')}
                </Label>
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary">
              {t('publicStore.waiterSheet.callWaiterDesc')}
            </Typography>
          </Box>

          {sheetState.canCallWaiter && (
            <Iconify icon="eva:arrow-ios-forward-fill" width={18} color="text.disabled" />
          )}
        </ButtonBase>

        {/* Opção 2: Fechar conta (somente se já houver pedido na mesa) */}
        {sheetState.showCloseBill && (
          <ButtonBase
            onClick={() => {
              onClose();
              onRequestCloseBill();
            }}
            sx={{
              width: 1,
              p: 2,
              borderRadius: 2,
              textAlign: 'left',
              display: 'flex',
              alignItems: 'center',
              gap: 1.75,
              border: (theme) => `1px solid ${theme.vars.palette.divider}`,
              bgcolor: 'background.paper',
              transition: 'background-color 0.15s ease, border-color 0.15s ease',
              '&:hover': {
                bgcolor: 'action.hover',
                borderColor: 'text.primary',
              },
            }}
          >
            <Box
              sx={{
                width: 44,
                height: 44,
                borderRadius: 1.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                bgcolor: (theme) => varAlpha(theme.vars.palette.success.mainChannel, 0.12),
                color: 'success.dark',
              }}
            >
              <Iconify icon="solar:bill-list-bold-duotone" width={24} />
            </Box>

            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Stack direction="row" alignItems="center" spacing={1}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {t('publicStore.waiterSheet.closeBillTitle')}
                </Typography>
                {sheetState.isBillRequestActive && (
                  <Label color="warning" variant="soft">
                    {t('publicStore.waiterSheet.buttonBillActive')}
                  </Label>
                )}
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {t('publicStore.waiterSheet.closeBillDesc')}
              </Typography>
            </Box>

            <Iconify icon="eva:arrow-ios-forward-fill" width={18} color="text.disabled" />
          </ButtonBase>
        )}
      </Stack>
    </Drawer>
  );
}
