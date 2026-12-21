import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import Checkbox from '@mui/material/Checkbox';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';

import { fTime } from 'src/utils/format-time';

import { varAlpha } from 'src/theme/styles';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

import { resolveOrderStationItems } from '../kitchen-station-domain';
import {
  formatKitchenTimer,
  getKitchenSlaLevel,
  computeElapsedSeconds,
} from '../kitchen-kds-domain';

import type { KitchenSlaLevel } from '../kitchen-kds-domain';
import type { KitchenStationConfig } from '../kitchen-station-domain';

// ----------------------------------------------------------------------

const SLA_COLOR: Record<KitchenSlaLevel, 'success' | 'warning' | 'error'> = {
  on_time: 'success',
  warning: 'warning',
  delayed: 'error',
};

const SLA_LABEL: Record<KitchenSlaLevel, string> = {
  on_time: 'No prazo',
  warning: 'Atenção',
  delayed: 'Atrasado',
};

type Props = {
  orders: OnlineOrder[];
  station: KitchenStationConfig;
  nextStationName: string | null;
  productCategoryById: Record<string, string>;
  columns: 3 | 4 | 5;
  fontScale: number;
  nowMs: number;
  targetMinutes: number;
  updatingId: string | null;
  onToggleItemCheck: (order: OnlineOrder, itemIndex: number) => void;
  onConcludeOrder: (order: OnlineOrder) => void;
  onPrintOrder: (order: OnlineOrder) => void;
};

export function KitchenStationBoard({
  orders,
  station,
  nextStationName,
  productCategoryById,
  columns,
  fontScale,
  nowMs,
  targetMinutes,
  updatingId,
  onToggleItemCheck,
  onConcludeOrder,
  onPrintOrder,
}: Props) {
  if (orders.length === 0) {
    return (
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          p: 4,
          gap: 1.5,
        }}
      >
        <Iconify
          icon="solar:check-circle-bold-duotone"
          width={64}
          sx={{ color: 'success.main' }}
        />
        <Typography variant="h4" sx={{ fontWeight: 700, color: 'text.primary' }}>
          {station.name} em dia!
        </Typography>
        <Typography variant="body1" sx={{ color: 'text.secondary' }}>
          Novos pedidos desta praça aparecerão aqui automaticamente por ordem de chegada.
        </Typography>
      </Box>
    );
  }

  const visibleOrders = orders.slice(0, columns);

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        p: 2,
        display: 'grid',
        gap: 2,
        gridTemplateColumns: {
          xs: '1fr',
          sm: 'repeat(2, minmax(0, 1fr))',
          md: `repeat(${columns}, minmax(0, 1fr))`,
        },
        overflowY: { xs: 'auto', md: 'hidden' },
      }}
    >
      {visibleOrders.map((order, index) => {
        const elapsedSec = computeElapsedSeconds(order, nowMs);
        const sla = getKitchenSlaLevel(elapsedSec / 60, targetMinutes);
        const slaColor = SLA_COLOR[sla];
        const stationItems = resolveOrderStationItems(order, station, productCategoryById);
        const itemsToRender =
          stationItems.length > 0
            ? stationItems
            : (order.items || []).map((item, originalIndex) => ({ item, originalIndex }));

        const checkedKeys = new Set(
          order.kitchenStationProgress?.[station.id]?.checkedItemKeys || []
        );

        const channelMeta =
          order.deliveryType === 'table'
            ? {
                label: order.tableNumber ? `Mesa ${order.tableNumber}` : 'Mesa',
                color: 'warning' as const,
                icon: 'solar:plate-bold-duotone',
              }
            : order.deliveryType === 'delivery'
              ? {
                  label: 'Delivery',
                  color: 'info' as const,
                  icon: 'solar:scooter-bold-duotone',
                }
              : {
                  label: 'Retirada',
                  color: 'secondary' as const,
                  icon: 'solar:bag-check-bold-duotone',
                };

        const subActor =
          order.deliveryType === 'table'
            ? order.waiterName || order.customerName || 'Garçom'
            : order.customerName || 'Balcão';

        const concludeLabel = nextStationName
          ? `Enviar → ${nextStationName}`
          : 'Marcar como Pronto';

        return (
          <Card
            key={order.id}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              height: '100%',
              borderWidth: sla === 'delayed' ? 2 : 1,
              borderStyle: 'solid',
              borderColor: (theme) =>
                sla === 'delayed'
                  ? theme.vars.palette.error.main
                  : sla === 'warning'
                    ? theme.vars.palette.warning.main
                    : theme.vars.palette.divider,
            }}
          >
            {/* Cabeçalho padrão do sistema */}
            <Box
              sx={{
                p: 2,
                bgcolor: (theme) => varAlpha(theme.vars.palette[slaColor].mainChannel, 0.12),
                borderBottom: (theme) => `1px solid ${theme.vars.palette.divider}`,
              }}
            >
              <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontWeight: 900,
                      fontSize: `${1.25 * fontScale}rem`,
                    }}
                  >
                    #{index + 1}
                  </Typography>
                  <Label
                    variant="filled"
                    color={channelMeta.color}
                    startIcon={<Iconify icon={channelMeta.icon} width={15} />}
                  >
                    {channelMeta.label}
                  </Label>
                </Stack>

                <Stack alignItems="flex-end" sx={{ flexShrink: 0 }}>
                  <Typography
                    color={`${slaColor}.main`}
                    sx={{
                      fontWeight: 900,
                      fontVariantNumeric: 'tabular-nums',
                      fontSize: `${1.35 * fontScale}rem`,
                      lineHeight: 1,
                    }}
                  >
                    {formatKitchenTimer(elapsedSec)}
                  </Typography>
                  <Typography
                    variant="caption"
                    color={`${slaColor}.main`}
                    sx={{ fontWeight: 700, mt: 0.25 }}
                  >
                    {SLA_LABEL[sla]}
                  </Typography>
                </Stack>
              </Stack>

              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={1}
                sx={{ mt: 1 }}
              >
                <Typography
                  noWrap
                  sx={{
                    fontWeight: 800,
                    fontSize: `${1.05 * fontScale}rem`,
                    color: 'text.primary',
                  }}
                >
                  {subActor}
                </Typography>
                <Typography
                  variant="caption"
                  color="text.secondary"
                  sx={{ flexShrink: 0, fontFamily: 'monospace', fontWeight: 600 }}
                >
                  #{order.code} • {order.createdAt ? fTime(order.createdAt) : ''}
                </Typography>
              </Stack>
            </Box>

            {/* Lista de itens com o mesmo padrão de Checkbox de /dashboard/pos/kitchen */}
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                p: 1.75,
                display: 'flex',
                flexDirection: 'column',
                gap: 1.25,
              }}
            >
              {itemsToRender.map(({ item, originalIndex }) => {
                const checked = checkedKeys.has(String(originalIndex));
                const complementsText = (item.complements || [])
                  .map((c) => `${c.qty > 1 ? `${c.qty}x ` : ''}${c.optionName}`)
                  .join(', ');

                return (
                  <Box
                    key={`${order.id}-${originalIndex}`}
                    onClick={() => onToggleItemCheck(order, originalIndex)}
                    sx={{
                      p: 1.1,
                      borderRadius: 1,
                      cursor: 'pointer',
                      bgcolor: checked ? 'action.hover' : 'background.neutral',
                      opacity: checked ? 0.58 : 1,
                      transition: 'opacity 0.15s ease, background-color 0.15s ease',
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="flex-start">
                      <Checkbox size="small" checked={checked} sx={{ p: 0.25, mt: 0.25 }} />

                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography
                          sx={{
                            fontWeight: 700,
                            fontSize: `${1.05 * fontScale}rem`,
                            textDecoration: checked ? 'line-through' : 'none',
                            lineHeight: 1.3,
                            color: 'text.primary',
                            wordBreak: 'break-word',
                          }}
                        >
                          {item.qty}x {item.productName}
                        </Typography>

                        {complementsText && (
                          <Typography
                            sx={{
                              mt: 0.25,
                              fontSize: `${0.88 * fontScale}rem`,
                              color: 'text.secondary',
                              textDecoration: checked ? 'line-through' : 'none',
                              lineHeight: 1.3,
                            }}
                          >
                            ({complementsText})
                          </Typography>
                        )}

                        {item.notes && (
                          <Alert
                            severity="warning"
                            icon={<Iconify icon="solar:danger-triangle-bold" width={16} />}
                            sx={{ mt: 0.75, py: 0, px: 1, '& .MuiAlert-message': { py: 0.5 } }}
                          >
                            <Typography variant="caption" sx={{ fontWeight: 700 }}>
                              {item.notes}
                            </Typography>
                          </Alert>
                        )}
                      </Box>
                    </Stack>
                  </Box>
                );
              })}

              {order.notes && (
                <Alert severity="info" sx={{ mt: 'auto', py: 0.5 }}>
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    Obs. do pedido: {order.notes}
                  </Typography>
                </Alert>
              )}
            </Box>

            <Divider />

            {/* Rodapé fixo: Imprimir notinha + Marcar como Pronto */}
            <Box sx={{ p: 1.5 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Tooltip title="Imprimir pedido (notinha)">
                  <IconButton
                    onClick={() => onPrintOrder(order)}
                    aria-label="Imprimir pedido"
                    sx={{
                      width: 46,
                      height: 46,
                      borderRadius: 1.25,
                      border: (theme) => `1px solid ${theme.vars.palette.divider}`,
                    }}
                  >
                    <Iconify icon="solar:printer-minimalistic-bold" width={22} />
                  </IconButton>
                </Tooltip>

                <LoadingButton
                  fullWidth
                  size="large"
                  variant="contained"
                  color="success"
                  loading={updatingId === order.id}
                  onClick={() => onConcludeOrder(order)}
                  startIcon={<Iconify icon="solar:check-circle-bold" />}
                  sx={{
                    height: 46,
                    fontSize: `${0.95 * fontScale}rem`,
                    fontWeight: 800,
                  }}
                >
                  {concludeLabel}
                </LoadingButton>
              </Stack>
            </Box>
          </Card>
        );
      })}
    </Box>
  );
}

export function KitchenQueueOverflowHint({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <Button
      size="small"
      disableRipple
      sx={{
        pointerEvents: 'none',
        color: 'text.secondary',
        fontWeight: 700,
        fontSize: 13,
        minWidth: 0,
        px: 0.75,
      }}
    >
      +{count} na fila
    </Button>
  );
}
