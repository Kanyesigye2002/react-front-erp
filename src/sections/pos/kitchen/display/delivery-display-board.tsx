import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import { keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { fTime } from 'src/utils/format-time';

import { varAlpha } from 'src/theme/styles';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

import { formatKitchenTimer } from '../kitchen-kds-domain';

// ----------------------------------------------------------------------

const pulseGlow = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.55); }
  50% { box-shadow: 0 0 24px 4px rgba(34, 197, 94, 0.35); }
  100% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0); }
`;

const PAYMENT_LABEL: Record<OnlineOrder['paymentMethod'], string> = {
  cash: 'Dinheiro',
  pix: 'PIX',
  debit_card: 'Débito',
  credit_card: 'Crédito',
};

function elapsedSince(iso: string | undefined, nowMs: number): string {
  const start = Date.parse(iso || '');
  if (!Number.isFinite(start)) return '00:00';
  return formatKitchenTimer(Math.max(0, Math.floor((nowMs - start) / 1000)));
}

type Props = {
  preparing: OnlineOrder[];
  ready: OnlineOrder[];
  outForDelivery: OnlineOrder[];
  highlightedIds: Set<string>;
  nowMs: number;
};

export function DeliveryDisplayBoard({
  preparing,
  ready,
  outForDelivery,
  highlightedIds,
  nowMs,
}: Props) {
  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        p: 2,
        bgcolor: 'background.default',
        display: 'grid',
        gap: 2,
        gridTemplateColumns: {
          xs: '1fr',
          md: '1fr 1.3fr 0.85fr',
        },
      }}
    >
      {/* EM PREPARO */}
      <Card
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
          border: (theme) => `1px solid ${theme.vars.palette.divider}`,
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: 'warning.main',
            color: 'warning.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', letterSpacing: 0.8 }}>
            EM PREPARO
          </Typography>
          <Label variant="filled" color="default" sx={{ fontWeight: 900 }}>
            {preparing.length}
          </Label>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {preparing.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: '1.05rem' }}>
              Nenhum pedido
            </Typography>
          ) : (
            <Stack spacing={1.5}>
              {preparing.map((order) => (
                <Box
                  key={order.id}
                  sx={{
                    p: 1.75,
                    borderRadius: 1.5,
                    bgcolor: 'background.neutral',
                    border: (theme) => `1px solid ${theme.vars.palette.divider}`,
                    borderLeft: (theme) => `5px solid ${theme.vars.palette.warning.main}`,
                  }}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    spacing={1}
                  >
                    <Typography
                      sx={{
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: 'text.secondary',
                        fontFamily: 'monospace',
                      }}
                    >
                      #{order.code}
                    </Typography>
                    <Typography
                      sx={{
                        fontFamily: 'monospace',
                        fontWeight: 800,
                        fontSize: '1rem',
                        color: 'warning.main',
                      }}
                    >
                      {elapsedSince(order.acceptedAt || order.createdAt, nowMs)}
                    </Typography>
                  </Stack>
                  {order.customerName?.trim() && (
                    <Typography
                      noWrap
                      sx={{ mt: 0.25, fontWeight: 900, fontSize: '1.2rem', color: 'text.primary' }}
                    >
                      {order.customerName}
                    </Typography>
                  )}
                  {order.customerAddress && (
                    <Typography
                      sx={{
                        mt: 0.35,
                        fontSize: '0.9rem',
                        color: 'text.secondary',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {order.customerAddress}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </Box>
      </Card>

      {/* PRONTO PARA COLETA */}
      <Card
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
          border: (theme) => `1px solid ${theme.vars.palette.divider}`,
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: 'success.main',
            color: 'success.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" alignItems="center" spacing={1}>
            <Iconify icon="solar:scooter-bold" width={24} />
            <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', letterSpacing: 0.8 }}>
              PRONTO PARA COLETA
            </Typography>
          </Stack>
          <Label variant="filled" color="default" sx={{ fontWeight: 900 }}>
            {ready.length}
          </Label>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {ready.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: '1.05rem' }}>
              Nenhuma entrega aguardando motoboy
            </Typography>
          ) : (
            <Stack spacing={1.75}>
              {ready.map((order) => {
                const isHighlighted = highlightedIds.has(order.id);
                const isPaidOnline =
                  order.paymentChannel === 'online' && order.paymentStatus === 'confirmed';

                return (
                  <Box
                    key={order.id}
                    sx={{
                      p: 2,
                      borderRadius: 1.5,
                      bgcolor: (theme) =>
                        isHighlighted
                          ? varAlpha(theme.vars.palette.success.mainChannel, 0.2)
                          : varAlpha(theme.vars.palette.success.mainChannel, 0.1),
                      border: (theme) =>
                        isHighlighted
                          ? `2px solid ${theme.vars.palette.success.main}`
                          : `1px solid ${varAlpha(theme.vars.palette.success.mainChannel, 0.35)}`,
                      borderLeft: (theme) => `6px solid ${theme.vars.palette.success.main}`,
                      animation: isHighlighted
                        ? `${pulseGlow} 1.4s ease-in-out infinite`
                        : 'none',
                    }}
                  >
                    <Stack
                      direction="row"
                      alignItems="center"
                      justifyContent="space-between"
                      spacing={1}
                    >
                      <Typography
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.95rem',
                          color: 'text.secondary',
                          fontFamily: 'monospace',
                        }}
                      >
                        #{order.code}
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Label variant="soft" color={isPaidOnline ? 'success' : 'warning'}>
                          {isPaidOnline
                            ? 'Pago online'
                            : `Cobrar: ${PAYMENT_LABEL[order.paymentMethod]}`}
                        </Label>
                        <Typography
                          sx={{
                            fontFamily: 'monospace',
                            fontWeight: 800,
                            fontSize: '1.05rem',
                            color: 'success.main',
                          }}
                        >
                          {elapsedSince(order.readyAt || order.updatedAt, nowMs)}
                        </Typography>
                      </Stack>
                    </Stack>

                    {order.customerName?.trim() && (
                      <Typography
                        noWrap
                        sx={{
                          mt: 0.35,
                          fontWeight: 900,
                          fontSize: '1.45rem',
                          color: 'text.primary',
                        }}
                      >
                        {order.customerName}
                      </Typography>
                    )}

                    {order.customerAddress && (
                      <Stack
                        direction="row"
                        spacing={0.75}
                        alignItems="flex-start"
                        sx={{ mt: 0.5 }}
                      >
                        <Iconify
                          icon="solar:map-point-bold"
                          width={18}
                          sx={{ color: 'success.main', mt: 0.25, flexShrink: 0 }}
                        />
                        <Typography
                          sx={{ fontSize: '0.98rem', color: 'text.secondary', lineHeight: 1.35 }}
                        >
                          {order.customerAddress}
                        </Typography>
                      </Stack>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}
        </Box>
      </Card>

      {/* EM ROTA */}
      <Card
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          overflow: 'hidden',
          border: (theme) => `1px solid ${theme.vars.palette.divider}`,
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: 'info.main',
            color: 'info.contrastText',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', letterSpacing: 0.8 }}>
            EM ROTA
          </Typography>
          <Label variant="filled" color="default" sx={{ fontWeight: 900 }}>
            {outForDelivery.length}
          </Label>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {outForDelivery.length === 0 ? (
            <Typography sx={{ color: 'text.secondary', fontSize: '1.05rem' }}>
              Nenhum pedido
            </Typography>
          ) : (
            <Stack spacing={1.25}>
              {outForDelivery.map((order) => (
                <Box
                  key={order.id}
                  sx={{
                    p: 1.5,
                    borderRadius: 1.5,
                    bgcolor: 'background.neutral',
                    border: (theme) => `1px solid ${theme.vars.palette.divider}`,
                    borderLeft: (theme) => `4px solid ${theme.vars.palette.info.main}`,
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography
                      sx={{
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: 'text.secondary',
                        fontFamily: 'monospace',
                      }}
                    >
                      #{order.code}
                    </Typography>
                    <Typography sx={{ fontSize: '0.85rem', color: 'info.main', fontWeight: 700 }}>
                      {order.dispatchedAt ? fTime(order.dispatchedAt) : ''}
                    </Typography>
                  </Stack>
                  {order.customerName?.trim() && (
                    <Typography
                      noWrap
                      sx={{ mt: 0.25, fontWeight: 800, fontSize: '1.1rem', color: 'text.primary' }}
                    >
                      {order.customerName}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </Box>
      </Card>
    </Box>
  );
}
