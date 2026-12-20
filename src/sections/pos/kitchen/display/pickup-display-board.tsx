import type { OnlineOrder } from 'src/api/firestore/online-orders';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import { keyframes } from '@mui/material/styles';
import Typography from '@mui/material/Typography';

import { varAlpha } from 'src/theme/styles';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

const pulseGlow = keyframes`
  0% {
    box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.55);
    transform: scale(1);
  }
  50% {
    box-shadow: 0 0 24px 6px rgba(34, 197, 94, 0.35);
    transform: scale(1.01);
  }
  100% {
    box-shadow: 0 0 0 0 rgba(34, 197, 94, 0);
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
        bgcolor: 'background.default',
      }}
    >
      {latestHighlighted && (
        <Box
          sx={{
            px: 3,
            py: 1.75,
            borderRadius: 2,
            bgcolor: 'success.main',
            color: 'success.contrastText',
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
            {latestHighlighted.customerName?.trim()
              ? `${latestHighlighted.customerName.trim().toUpperCase()} — `
              : ''}
            #{latestHighlighted.code} PRONTO PARA RETIRADA!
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
              px: 2.5,
              py: 1.5,
              bgcolor: 'warning.main',
              color: 'warning.contrastText',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography sx={{ fontWeight: 900, fontSize: '1.4rem', letterSpacing: 1 }}>
              EM PREPARO
            </Typography>
            <Label variant="filled" color="default" sx={{ fontSize: '1rem', fontWeight: 900 }}>
              {preparing.length}
            </Label>
          </Box>

          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
            {preparing.length === 0 ? (
              <Typography sx={{ color: 'text.secondary', fontSize: '1.1rem' }}>
                Nenhum pedido
              </Typography>
            ) : (
              <Stack spacing={1.5}>
                {preparing.map((order) => {
                  const customerName = order.customerName?.trim();
                  return (
                    <Box
                      key={order.id}
                      sx={{
                        px: 2.5,
                        py: 2,
                        borderRadius: 1.5,
                        bgcolor: 'background.neutral',
                        border: (theme) => `1px solid ${theme.vars.palette.divider}`,
                        borderLeft: (theme) => `5px solid ${theme.vars.palette.warning.main}`,
                      }}
                    >
                      <Typography
                        noWrap
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.95rem',
                          color: 'text.secondary',
                          fontFamily: 'monospace',
                        }}
                      >
                        #{order.code}
                      </Typography>
                      <Typography
                        noWrap
                        sx={{
                          mt: 0.25,
                          fontWeight: 900,
                          fontSize: { xs: '1.5rem', md: '2rem' },
                          lineHeight: 1.15,
                          color: 'text.primary',
                        }}
                      >
                        {customerName || `#${order.code}`}
                      </Typography>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Box>
        </Card>

        {/* PRONTO */}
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
              px: 2.5,
              py: 1.5,
              bgcolor: 'success.main',
              color: 'success.contrastText',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography sx={{ fontWeight: 900, fontSize: '1.4rem', letterSpacing: 1 }}>
              PRONTO
            </Typography>
            <Label variant="filled" color="default" sx={{ fontSize: '1rem', fontWeight: 900 }}>
              {ready.length}
            </Label>
          </Box>

          <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: 2 }}>
            {ready.length === 0 ? (
              <Typography sx={{ color: 'text.secondary', fontSize: '1.1rem' }}>
                Nenhum pedido
              </Typography>
            ) : (
              <Stack spacing={1.5}>
                {ready.map((order) => {
                  const customerName = order.customerName?.trim();
                  const isHighlighted = highlightedIds.has(order.id);
                  return (
                    <Box
                      key={order.id}
                      sx={{
                        px: 2.5,
                        py: 2.25,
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
                        <Box sx={{ minWidth: 0, flex: 1 }}>
                          <Typography
                            noWrap
                            sx={{
                              fontWeight: 700,
                              fontSize: '1rem',
                              color: 'text.secondary',
                              fontFamily: 'monospace',
                            }}
                          >
                            #{order.code}
                          </Typography>
                          <Typography
                            noWrap
                            sx={{
                              mt: 0.25,
                              fontWeight: 900,
                              fontSize: { xs: '1.75rem', md: '2.35rem' },
                              lineHeight: 1.1,
                              color: 'text.primary',
                            }}
                          >
                            {customerName || `#${order.code}`}
                          </Typography>
                        </Box>

                        {isHighlighted && (
                          <Iconify
                            icon="solar:bell-bing-bold"
                            width={32}
                            sx={{ color: 'success.main', flexShrink: 0 }}
                          />
                        )}
                      </Stack>
                    </Box>
                  );
                })}
              </Stack>
            )}
          </Box>
        </Card>
      </Box>
    </Box>
  );
}
