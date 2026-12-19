import type { Enterprise } from 'src/api/firestore/platform';
import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ToggleButton from '@mui/material/ToggleButton';
import DialogContent from '@mui/material/DialogContent';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';

import { useTranslate } from 'src/locales';

import { Iconify } from 'src/components/iconify';

import { OrderTicketRenderer } from './order-ticket-renderer';
import { resolveOrderTicketConfig } from './order-ticket-config';

import type { OrderTicketPrintMode } from './order-ticket-config';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  order: OnlineOrder;
  enterprise?: Enterprise | null;
  autoPrint?: boolean;
  onAutoPrintDone?: () => void;
};

export function OrderTicketPrintDialog({
  open,
  onClose,
  order,
  enterprise,
  autoPrint,
  onAutoPrintDone,
}: Props) {
  const { t } = useTranslate('common');
  const config = useMemo(
    () => resolveOrderTicketConfig(enterprise?.orderTicketConfig),
    [enterprise?.orderTicketConfig]
  );

  const [mode, setMode] = useState<OrderTicketPrintMode>(config.defaultPrintMode);

  useEffect(() => {
    if (open) {
      setMode(config.defaultPrintMode);
    }
  }, [open, config.defaultPrintMode]);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  useEffect(() => {
    if (!open || !autoPrint) {
      return undefined;
    }

    const handleAfterPrint = () => {
      onAutoPrintDone?.();
    };

    window.addEventListener('afterprint', handleAfterPrint, { once: true });
    const timer = window.setTimeout(() => {
      window.print();
    }, 180);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', handleAfterPrint);
    };
  }, [open, autoPrint, onAutoPrintDone]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.getAttribute('contenteditable') === 'true'
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (e.key === 'Enter' || (!e.ctrlKey && !e.metaKey && key === 'p')) {
        e.preventDefault();
        handlePrint();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, handlePrint]);

  const showDelivery = mode === 'delivery' || mode === 'both';
  const showKitchen = mode === 'kitchen' || mode === 'both';
  const paperWidthMm = config.paperWidth;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="sm"
      fullWidth
      PaperProps={{
        sx: {
          '@media print': {
            boxShadow: 'none',
            m: 0,
            maxWidth: 'none',
            width: 'auto',
          },
        },
      }}
    >
      {open && (
        <style>{`
          @media print {
            @page {
              size: ${paperWidthMm} auto;
              margin: 0;
            }
            body * {
              visibility: hidden !important;
            }
            #order-ticket-print-area,
            #order-ticket-print-area * {
              visibility: visible !important;
            }
            #order-ticket-print-area {
              position: fixed !important;
              left: 0 !important;
              top: 0 !important;
              width: ${paperWidthMm} !important;
              padding: 0 !important;
              margin: 0 !important;
              background: #fff !important;
            }
          }
        `}</style>
      )}

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        alignItems={{ xs: 'stretch', sm: 'center' }}
        justifyContent="space-between"
        spacing={1.5}
        sx={{
          px: 2.5,
          py: 1.75,
          borderBottom: (theme) => `1px solid ${theme.vars.palette.divider}`,
          '@media print': { display: 'none' },
        }}
      >
        <Stack direction="row" alignItems="center" spacing={1}>
          <Iconify icon="solar:printer-minimalistic-bold" width={22} />
          <Box>
            <Typography variant="subtitle1">
              {t('orderTicket.printDialog.title', { defaultValue: 'Imprimir Pedido (Notinha)' })}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {order.code} • {order.customerName} ({paperWidthMm})
            </Typography>
          </Box>
        </Stack>

        <Stack direction="row" spacing={1} alignItems="center" justifyContent="flex-end">
          <Button
            variant="contained"
            size="small"
            startIcon={<Iconify icon="solar:printer-minimalistic-bold" />}
            onClick={handlePrint}
          >
            {t('orderTicket.printDialog.print', { defaultValue: 'Imprimir' })}
          </Button>
          <IconButton size="small" onClick={onClose}>
            <Iconify icon="mingcute:close-line" />
          </IconButton>
        </Stack>
      </Stack>

      <Box
        sx={{
          px: 2.5,
          py: 1.5,
          bgcolor: 'background.neutral',
          borderBottom: (theme) => `1px solid ${theme.vars.palette.divider}`,
          '@media print': { display: 'none' },
        }}
      >
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={mode}
          onChange={(_, val: OrderTicketPrintMode | null) => {
            if (val) setMode(val);
          }}
        >
          <ToggleButton value="both">
            {t('orderTicket.modes.both', { defaultValue: 'Ambas (Pedido + Cozinha)' })}
          </ToggleButton>
          <ToggleButton value="delivery">
            {t('orderTicket.modes.delivery', { defaultValue: 'Pedido / Entregador' })}
          </ToggleButton>
          <ToggleButton value="kitchen">
            {t('orderTicket.modes.kitchen', { defaultValue: 'Cozinha' })}
          </ToggleButton>
        </ToggleButtonGroup>
      </Box>

      <DialogContent
        sx={{
          bgcolor: 'grey.100',
          py: 3,
          '@media print': {
            p: 0,
            bgcolor: '#fff',
            overflow: 'visible',
          },
        }}
      >
        <Box id="order-ticket-print-area">
          {showDelivery && (
            <Box>
              <OrderTicketRenderer
                order={order}
                enterprise={enterprise}
                config={config}
                profile="delivery"
              />
            </Box>
          )}

          {showDelivery && showKitchen && (
            <>
              <Divider
                sx={{
                  my: 2.5,
                  borderStyle: 'dashed',
                  '@media print': { display: 'none' },
                }}
              >
                <Typography variant="caption" color="text.secondary">
                  {t('orderTicket.printDialog.cutLine', {
                    defaultValue: 'Corte térmico — Via Cozinha',
                  })}
                </Typography>
              </Divider>
              <Box
                sx={{
                  display: 'none',
                  '@media print': {
                    display: 'block',
                    breakAfter: 'page',
                    pageBreakAfter: 'always',
                    height: 0,
                  },
                }}
              />
            </>
          )}

          {showKitchen && (
            <Box>
              <OrderTicketRenderer
                order={order}
                enterprise={enterprise}
                config={config}
                profile="kitchen"
              />
            </Box>
          )}
        </Box>
      </DialogContent>
    </Dialog>
  );
}
