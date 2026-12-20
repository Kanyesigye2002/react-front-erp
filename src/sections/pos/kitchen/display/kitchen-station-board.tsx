import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';

import { fTime } from 'src/utils/format-time';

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

const SLA_BG: Record<KitchenSlaLevel, string> = {
  on_time: '#22A055',
  warning: '#E59500',
  delayed: '#DC2626',
};

const CHANNEL_ACCENT: Record<OnlineOrder['deliveryType'], { border: string; badgeBg: string; label: string }> = {
  table: { border: '#7C3AED', badgeBg: '#7C3AED', label: 'Mesa' },
  delivery: { border: '#0284C7', badgeBg: '#0284C7', label: 'Delivery' },
  pickup: { border: '#EA580C', badgeBg: '#EA580C', label: 'Retirada' },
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
          color: '#6B7280',
          gap: 1.5,
        }}
      >
        <Iconify icon="solar:check-circle-bold-duotone" width={64} sx={{ color: '#22A055' }} />
        <Typography variant="h4" sx={{ fontWeight: 700, color: '#111827' }}>
          {station.name} em dia!
        </Typography>
        <Typography variant="body1" sx={{ color: '#6B7280' }}>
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
        p: 1.5,
        display: 'grid',
        gap: 1.5,
        gridTemplateColumns: {
          xs: '1fr',
          sm: 'repeat(2, minmax(0, 1fr))',
          md: `repeat(${columns}, minmax(0, 1fr))`,
        },
        overflowY: { xs: 'auto', md: 'hidden' },
      }}
    >
      {visibleOrders.map((order) => {
        const elapsedSec = computeElapsedSeconds(order, nowMs);
        const sla = getKitchenSlaLevel(elapsedSec / 60, targetMinutes);
        const accent = CHANNEL_ACCENT[order.deliveryType] || CHANNEL_ACCENT.pickup;
        const stationItems = resolveOrderStationItems(order, station, productCategoryById);
        const itemsToRender =
          stationItems.length > 0
            ? stationItems
            : (order.items || []).map((item, originalIndex) => ({ item, originalIndex }));

        const checkedKeys = new Set(
          order.kitchenStationProgress?.[station.id]?.checkedItemKeys || []
        );

        const primaryTitle =
          order.deliveryType === 'table'
            ? order.tableNumber
              ? `Mesa ${order.tableNumber}`
              : `Mesa #${order.code}`
            : `Pedido #${order.code}`;

        const subActor =
          order.deliveryType === 'table'
            ? order.waiterName || 'Garçom'
            : order.customerName || 'Balcão';

        const concludeLabel = nextStationName ? `Enviar → ${nextStationName}` : 'Concluir';

        return (
          <Box
            key={order.id}
            sx={{
              display: 'flex',
              flexDirection: 'column',
              minHeight: 0,
              height: '100%',
              bgcolor: '#FFFFFF',
              borderRadius: 2,
              border: '1px solid #E5E7EB',
              borderLeft: `5px solid ${accent.border}`,
              boxShadow: '0 2px 8px rgba(15, 23, 42, 0.06)',
              overflow: 'hidden',
            }}
          >
            {/* Header */}
            <Box sx={{ px: 2, pt: 1.5, pb: 1.25 }}>
              <Stack direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1}>
                <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
                  <Box
                    sx={{
                      width: 12,
                      height: 12,
                      borderRadius: '50%',
                      bgcolor: sla === 'delayed' ? '#DC2626' : '#EF4444',
                      flexShrink: 0,
                    }}
                  />
                  <Typography
                    noWrap
                    sx={{
                      fontWeight: 800,
                      color: '#111827',
                      fontSize: `${1.35 * fontScale}rem`,
                      lineHeight: 1.15,
                    }}
                  >
                    {primaryTitle}
                  </Typography>
                </Stack>

                <Box
                  sx={{
                    px: 1.1,
                    py: 0.35,
                    borderRadius: 1,
                    bgcolor: SLA_BG[sla],
                    color: '#FFFFFF',
                    fontFamily: 'monospace',
                    fontWeight: 800,
                    fontSize: `${1.05 * fontScale}rem`,
                    lineHeight: 1.1,
                    flexShrink: 0,
                  }}
                >
                  {formatKitchenTimer(elapsedSec)}
                </Box>
              </Stack>

              <Stack
                direction="row"
                alignItems="center"
                spacing={0.75}
                sx={{ mt: 0.75, flexWrap: 'wrap' }}
              >
                <Chip
                  size="small"
                  label={accent.label}
                  sx={{
                    height: 20,
                    fontSize: 11,
                    fontWeight: 700,
                    bgcolor: accent.badgeBg,
                    color: '#FFFFFF',
                    borderRadius: 0.75,
                  }}
                />
                <Typography
                  noWrap
                  sx={{
                    fontSize: `${0.85 * fontScale}rem`,
                    color: '#4B5563',
                    fontWeight: 600,
                  }}
                >
                  {subActor}
                </Typography>
                <Typography
                  sx={{
                    fontSize: `${0.78 * fontScale}rem`,
                    color: '#9CA3AF',
                    ml: 'auto !important',
                  }}
                >
                  {order.createdAt ? fTime(order.createdAt) : ''}
                </Typography>
              </Stack>
            </Box>

            <Divider sx={{ borderColor: '#F3F4F6' }} />

            {/* Scrollable Items */}
            <Box
              sx={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                px: 1.5,
                py: 1.25,
                display: 'flex',
                flexDirection: 'column',
                gap: 1,
              }}
            >
              {itemsToRender.map(({ item, originalIndex }) => {
                const isChecked = checkedKeys.has(String(originalIndex));
                const complementsText = (item.complements || [])
                  .map((c) => `${c.qty > 1 ? `${c.qty}x ` : ''}${c.optionName}`)
                  .join(', ');

                return (
                  <Box
                    key={`${order.id}-${originalIndex}`}
                    onClick={() => onToggleItemCheck(order, originalIndex)}
                    sx={{
                      p: 1,
                      borderRadius: 1.5,
                      cursor: 'pointer',
                      border: isChecked ? '1px solid #D1D5DB' : '1px solid transparent',
                      bgcolor: isChecked ? '#F9FAFB' : 'transparent',
                      transition: 'background-color 0.15s ease',
                      '&:hover': { bgcolor: '#F3F4F6' },
                    }}
                  >
                    <Stack direction="row" alignItems="flex-start" spacing={1}>
                      <Iconify
                        icon={
                          isChecked
                            ? 'solar:check-circle-bold'
                            : 'ic:outline-radio-button-unchecked'
                        }
                        width={Math.round(22 * fontScale)}
                        sx={{
                          mt: 0.2,
                          flexShrink: 0,
                          color: isChecked ? '#22A055' : '#9CA3AF',
                        }}
                      />

                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography
                          sx={{
                            fontSize: `${1.12 * fontScale}rem`,
                            fontWeight: 700,
                            lineHeight: 1.3,
                            color: isChecked ? '#9CA3AF' : '#111827',
                            textDecoration: isChecked ? 'line-through' : 'none',
                            wordBreak: 'break-word',
                          }}
                        >
                          <Box
                            component="span"
                            sx={{
                              mr: 0.75,
                              color: isChecked ? '#9CA3AF' : '#111827',
                              fontWeight: 800,
                            }}
                          >
                            {item.qty}x
                          </Box>
                          {item.productName}
                        </Typography>

                        {complementsText && (
                          <Typography
                            sx={{
                              mt: 0.25,
                              fontSize: `${0.92 * fontScale}rem`,
                              color: isChecked ? '#9CA3AF' : '#4B5563',
                              textDecoration: isChecked ? 'line-through' : 'none',
                              lineHeight: 1.3,
                            }}
                          >
                            ({complementsText})
                          </Typography>
                        )}

                        {item.notes && (
                          <Box
                            sx={{
                              mt: 0.5,
                              px: 1,
                              py: 0.35,
                              borderRadius: 1,
                              bgcolor: '#FEF3C7',
                              color: '#92400E',
                              fontSize: `${0.85 * fontScale}rem`,
                              fontWeight: 600,
                            }}
                          >
                            Obs: {item.notes}
                          </Box>
                        )}
                      </Box>
                    </Stack>
                  </Box>
                );
              })}

              {order.notes && (
                <Box
                  sx={{
                    mt: 'auto',
                    p: 1.1,
                    borderRadius: 1.25,
                    bgcolor: '#FEF2F2',
                    border: '1px solid #FECACA',
                    color: '#991B1B',
                    fontSize: `${0.9 * fontScale}rem`,
                    fontWeight: 600,
                  }}
                >
                  Obs. pedido: {order.notes}
                </Box>
              )}
            </Box>

            {/* Footer Actions */}
            <Box
              sx={{
                p: 1.25,
                pt: 1,
                borderTop: '1px solid #F3F4F6',
                bgcolor: '#FAFAFA',
              }}
            >
              <Stack direction="row" spacing={1} alignItems="center">
                <IconButton
                  onClick={() => onPrintOrder(order)}
                  aria-label="Imprimir notinha da cozinha"
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: 1.25,
                    border: '1px solid #D1D5DB',
                    bgcolor: '#FFFFFF',
                    color: '#374151',
                    '&:hover': { bgcolor: '#F3F4F6' },
                  }}
                >
                  <Iconify icon="solar:printer-minimalistic-bold" width={22} />
                </IconButton>

                <LoadingButton
                  fullWidth
                  variant="contained"
                  loading={updatingId === order.id}
                  onClick={() => onConcludeOrder(order)}
                  sx={{
                    height: 44,
                    borderRadius: 1.25,
                    fontSize: `${1 * fontScale}rem`,
                    fontWeight: 800,
                    bgcolor: '#3CA55C',
                    color: '#FFFFFF',
                    '&:hover': { bgcolor: '#2F8B4B' },
                  }}
                >
                  {concludeLabel}
                </LoadingButton>
              </Stack>
            </Box>
          </Box>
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
        color: '#374151',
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
