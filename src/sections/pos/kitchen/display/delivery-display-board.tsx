import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import { keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { fTime } from 'src/utils/format-time';

import { Iconify } from 'src/components/iconify';

import { formatKitchenTimer } from '../kitchen-kds-domain';

// ----------------------------------------------------------------------

const pulseGlow = keyframes`
  0% { box-shadow: 0 0 0 0 rgba(56, 211, 153, 0.7); }
  50% { box-shadow: 0 0 24px 4px rgba(56, 211, 153, 0.4); }
  100% { box-shadow: 0 0 0 0 rgba(56, 211, 153, 0); }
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
        bgcolor: '#0F171E',
        display: 'grid',
        gap: 2,
        gridTemplateColumns: {
          xs: '1fr',
          md: '1fr 1.3fr 0.85fr',
        },
      }}
    >
      {/* EM PREPARO */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: '#161F28',
          border: '1px solid #243240',
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: '#F5B742',
            color: '#111827',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', letterSpacing: 0.8 }}>
            EM PREPARO
          </Typography>
          <Typography sx={{ fontWeight: 900, fontSize: '1.2rem' }}>{preparing.length}</Typography>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {preparing.length === 0 ? (
            <Typography sx={{ color: '#8A99A8', fontSize: '1.05rem' }}>Nenhum pedido</Typography>
          ) : (
            <Stack spacing={1.5}>
              {preparing.map((order) => (
                <Box
                  key={order.id}
                  sx={{
                    p: 1.75,
                    borderRadius: 1.75,
                    bgcolor: '#1E2A36',
                    border: '1px solid #2C3B4B',
                    borderLeft: '5px solid #F5B742',
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: '1.65rem',
                        color: '#F8FAFC',
                        fontFamily: 'monospace',
                      }}
                    >
                      #{order.code}
                    </Typography>
                    <Typography
                      sx={{
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: '1rem',
                        color: '#F5B742',
                      }}
                    >
                      {elapsedSince(order.acceptedAt || order.createdAt, nowMs)}
                    </Typography>
                  </Stack>
                  {order.customerName?.trim() && (
                    <Typography noWrap sx={{ mt: 0.5, fontWeight: 700, color: '#E2E8F0' }}>
                      {order.customerName}
                    </Typography>
                  )}
                  {order.customerAddress && (
                    <Typography
                      sx={{
                        mt: 0.35,
                        fontSize: '0.92rem',
                        color: '#94A3B8',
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
      </Box>

      {/* PRONTO PARA COLETA */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: '#161F28',
          border: '1px solid #243240',
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: '#38D399',
            color: '#06281E',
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
          <Typography sx={{ fontWeight: 900, fontSize: '1.2rem' }}>{ready.length}</Typography>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {ready.length === 0 ? (
            <Typography sx={{ color: '#8A99A8', fontSize: '1.05rem' }}>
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
                      borderRadius: 2,
                      bgcolor: isHighlighted ? '#0F3A2E' : '#1A2D2A',
                      border: isHighlighted ? '2px solid #38D399' : '1px solid #264A41',
                      borderLeft: '6px solid #38D399',
                      animation: isHighlighted
                        ? `${pulseGlow} 1.4s ease-in-out infinite`
                        : 'none',
                    }}
                  >
                    <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
                      <Typography
                        sx={{
                          fontWeight: 900,
                          fontSize: '2rem',
                          lineHeight: 1.05,
                          color: '#ECFDF5',
                          fontFamily: 'monospace',
                        }}
                      >
                        #{order.code}
                      </Typography>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip
                          size="small"
                          label={
                            isPaidOnline
                              ? 'Pago online'
                              : `Cobrar: ${PAYMENT_LABEL[order.paymentMethod]}`
                          }
                          sx={{
                            fontWeight: 800,
                            bgcolor: isPaidOnline ? '#065F46' : '#78350F',
                            color: isPaidOnline ? '#A7F3D0' : '#FDE68A',
                          }}
                        />
                        <Typography
                          sx={{
                            fontFamily: 'monospace',
                            fontWeight: 800,
                            fontSize: '1.05rem',
                            color: '#6EE7B7',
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
                          mt: 0.75,
                          fontWeight: 800,
                          fontSize: '1.15rem',
                          color: '#D1FAE5',
                        }}
                      >
                        {order.customerName}
                      </Typography>
                    )}

                    {order.customerAddress && (
                      <Stack direction="row" spacing={0.75} alignItems="flex-start" sx={{ mt: 0.5 }}>
                        <Iconify
                          icon="solar:map-point-bold"
                          width={18}
                          sx={{ color: '#38D399', mt: 0.25, flexShrink: 0 }}
                        />
                        <Typography sx={{ fontSize: '1rem', color: '#E2E8F0', lineHeight: 1.35 }}>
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
      </Box>

      {/* EM ROTA */}
      <Box
        sx={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          borderRadius: 2,
          overflow: 'hidden',
          bgcolor: '#161F28',
          border: '1px solid #243240',
        }}
      >
        <Box
          sx={{
            px: 2.25,
            py: 1.5,
            bgcolor: '#38BDF8',
            color: '#082F49',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <Typography sx={{ fontWeight: 900, fontSize: '1.25rem', letterSpacing: 0.8 }}>
            EM ROTA
          </Typography>
          <Typography sx={{ fontWeight: 900, fontSize: '1.2rem' }}>
            {outForDelivery.length}
          </Typography>
        </Box>

        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
          {outForDelivery.length === 0 ? (
            <Typography sx={{ color: '#8A99A8', fontSize: '1.05rem' }}>Nenhum pedido</Typography>
          ) : (
            <Stack spacing={1.25}>
              {outForDelivery.map((order) => (
                <Box
                  key={order.id}
                  sx={{
                    p: 1.5,
                    borderRadius: 1.5,
                    bgcolor: '#1B2836',
                    border: '1px solid #293D52',
                    borderLeft: '4px solid #38BDF8',
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Typography
                      sx={{
                        fontWeight: 900,
                        fontSize: '1.4rem',
                        color: '#E0F2FE',
                        fontFamily: 'monospace',
                      }}
                    >
                      #{order.code}
                    </Typography>
                    <Typography sx={{ fontSize: '0.85rem', color: '#7DD3FC', fontWeight: 700 }}>
                      {order.dispatchedAt ? fTime(order.dispatchedAt) : ''}
                    </Typography>
                  </Stack>
                  {order.customerName?.trim() && (
                    <Typography noWrap sx={{ mt: 0.35, fontSize: '0.95rem', color: '#CBD5E1' }}>
                      {order.customerName}
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  );
}
