import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import { keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

const pulseGlow = keyframes`
  0% {
    box-shadow: 0 0 0 0 rgba(56, 211, 153, 0.75);
    transform: scale(1);
  }
  50% {
    box-shadow: 0 0 28px 6px rgba(56, 211, 153, 0.45);
    transform: scale(1.015);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(56, 211, 153, 0);
    transform: scale(1);
  }
`;

type Props = {
  preparing: OnlineOrder[];
  ready: OnlineOrder[];
  highlightedIds: Set<string>;
};

export function PickupDisplayBoard({ preparing, ready, highlightedIds }: Props) {
  const latestHighlighted = ready.find((o) => highlightedIds.has(o.id)) || null;

  return (
    <Box
      sx={{
        flex: 1,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        p: 2,
        gap: 2,
        bgcolor: '#0F171E',
      }}
    >
      {latestHighlighted && (
        <Box
          sx={{
            px: 3,
            py: 1.75,
            borderRadius: 2,
            bgcolor: '#10B981',
            color: '#06281E',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1.5,
            animation: `${pulseGlow} 1.4s ease-in-out infinite`,
          }}
        >
          <Iconify icon="solar:bell-bing-bold" width={30} />
          <Typography
            sx={{
              fontWeight: 900,
              fontSize: { xs: '1.25rem', md: '1.75rem' },
              letterSpacing: 0.4,
            }}
          >
            PEDIDO #{latestHighlighted.code}
            {latestHighlighted.customerName?.trim()
              ? ` — ${latestHighlighted.customerName.trim().toUpperCase()}`
              : ''}{' '}
            PRONTO PARA RETIRADA!
          </Typography>
        </Box>
      )}

      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' },
          gap: 2,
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
              px: 2.5,
              py: 1.5,
              bgcolor: '#F5B742',
              color: '#111827',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography sx={{ fontWeight: 900, fontSize: '1.45rem', letterSpacing: 1 }}>
              EM PREPARO
            </Typography>
            <Typography sx={{ fontWeight: 900, fontSize: '1.35rem', opacity: 0.85 }}>
              {preparing.length}
            </Typography>
          </Box>

          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2.25 }}>
            {preparing.length === 0 ? (
              <Typography sx={{ color: '#8A99A8', fontSize: '1.15rem' }}>
                Nenhum pedido
              </Typography>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gap: 1.75,
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                }}
              >
                {preparing.map((order) => {
                  const customerName = order.customerName?.trim();
                  return (
                    <Box
                      key={order.id}
                      sx={{
                        p: 2,
                        borderRadius: 2,
                        bgcolor: '#1E2A36',
                        border: '1px solid #2C3B4B',
                        borderLeft: '5px solid #F5B742',
                      }}
                    >
                      <Typography
                        sx={{
                          fontWeight: 900,
                          fontSize: '2.1rem',
                          lineHeight: 1.1,
                          color: '#F8FAFC',
                          fontFamily: 'monospace',
                        }}
                      >
                        #{order.code}
                      </Typography>
                      {customerName && (
                        <Typography
                          noWrap
                          sx={{
                            mt: 0.75,
                            fontWeight: 700,
                            fontSize: '1.2rem',
                            color: '#CBD5E1',
                          }}
                        >
                          {customerName}
                        </Typography>
                      )}
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
        </Box>

        {/* PRONTO */}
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
              px: 2.5,
              py: 1.5,
              bgcolor: '#38D399',
              color: '#06281E',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography sx={{ fontWeight: 900, fontSize: '1.45rem', letterSpacing: 1 }}>
              PRONTO
            </Typography>
            <Typography sx={{ fontWeight: 900, fontSize: '1.35rem', opacity: 0.85 }}>
              {ready.length}
            </Typography>
          </Box>

          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2.25 }}>
            {ready.length === 0 ? (
              <Typography sx={{ color: '#8A99A8', fontSize: '1.15rem' }}>
                Nenhum pedido
              </Typography>
            ) : (
              <Box
                sx={{
                  display: 'grid',
                  gap: 1.75,
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                }}
              >
                {ready.map((order) => {
                  const customerName = order.customerName?.trim();
                  const isHighlighted = highlightedIds.has(order.id);
                  return (
                    <Box
                      key={order.id}
                      sx={{
                        p: 2.25,
                        borderRadius: 2,
                        bgcolor: isHighlighted ? '#0F3A2E' : '#1A2D2A',
                        border: isHighlighted ? '2px solid #38D399' : '1px solid #264A41',
                        borderLeft: '6px solid #38D399',
                        animation: isHighlighted
                          ? `${pulseGlow} 1.4s ease-in-out infinite`
                          : 'none',
                      }}
                    >
                      <Stack direction="row" alignItems="center" justifyContent="space-between">
                        <Typography
                          sx={{
                            fontWeight: 900,
                            fontSize: '2.45rem',
                            lineHeight: 1.05,
                            color: '#ECFDF5',
                            fontFamily: 'monospace',
                          }}
                        >
                          #{order.code}
                        </Typography>
                        {isHighlighted && (
                          <Iconify
                            icon="solar:bell-bing-bold"
                            width={26}
                            sx={{ color: '#38D399' }}
                          />
                        )}
                      </Stack>
                      {customerName && (
                        <Typography
                          noWrap
                          sx={{
                            mt: 0.75,
                            fontWeight: 800,
                            fontSize: '1.35rem',
                            color: '#A7F3D0',
                          }}
                        >
                          {customerName}
                        </Typography>
                      )}
                    </Box>
                  );
                })}
              </Box>
            )}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
