import type { ReactNode } from 'react';
import type { PlanCode } from 'src/api/firestore/plans';
import type { SubscriptionInvoice } from 'src/api/firestore/billing';

import { useState, useCallback } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';

import { fDate } from 'src/utils/format-time';
import { fCurrency } from 'src/utils/format-number';

import { useTranslate } from 'src/locales';

import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

export type InvoiceFallbackPlan = {
  planCode?: PlanCode | string | null;
  periodStart?: string | null;
  periodEnd?: string | null;
};

type Props = {
  open: boolean;
  invoice: SubscriptionInvoice | null;
  onClose: () => void;
  fallback?: InvoiceFallbackPlan;
};

function InvoiceRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack
      direction="row"
      spacing={2}
      alignItems="flex-start"
      justifyContent="space-between"
      sx={{ py: 0.75 }}
    >
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0, minWidth: 110 }}>
        {label}
      </Typography>
      <Box sx={{ textAlign: 'right', minWidth: 0, wordBreak: 'break-word' }}>{children}</Box>
    </Stack>
  );
}

function labelOrFallback(
  t: (key: string) => string,
  key: string,
  ptFallback: string
): string {
  const value = t(key);
  return !value || value === key ? ptFallback : value;
}

export function AccountBillingInvoiceDialog({ open, invoice, onClose, fallback }: Props) {
  const { t } = useTranslate('common');
  const [copied, setCopied] = useState(false);

  const tt = useCallback(
    (key: string, ptFallback: string) => labelOrFallback(t, key, ptFallback),
    [t]
  );

  const handleCopyId = useCallback(async () => {
    const id = invoice?.asaasPaymentId || invoice?.id;
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopied(true);
      toast.success(tt('billing.copied', 'ID copiado'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(tt('billing.copyError', 'Não foi possível copiar'));
    }
  }, [invoice?.asaasPaymentId, invoice?.id, tt]);

  if (!invoice) return null;

  const hasInvoicePlan = Boolean(invoice.planCode);
  const planCode = invoice.planCode || fallback?.planCode || null;
  const periodStart = invoice.periodStart || fallback?.periodStart || null;
  const periodEnd = invoice.periodEnd || fallback?.periodEnd || null;
  const legacyPlanNote = !hasInvoicePlan && Boolean(planCode || periodStart || periodEnd);
  const paymentId = invoice.asaasPaymentId || invoice.id;

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{tt('billing.invoiceDetails', 'Detalhes da fatura')}</DialogTitle>

      <DialogContent>
        <Stack spacing={0.5} sx={{ pt: 0.5 }}>
          <InvoiceRow label={tt('billing.value', 'Valor')}>
            <Typography variant="subtitle2">{fCurrency(invoice.value)}</Typography>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.status', 'Status')}>
            <Typography variant="body2">{invoice.status || '—'}</Typography>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.billingType', 'Forma')}>
            <Typography variant="body2">{invoice.billingType || '—'}</Typography>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.dueDate', 'Vencimento')}>
            <Typography variant="body2">
              {invoice.dueDate ? fDate(invoice.dueDate) : '—'}
            </Typography>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.invoicePaidAt', 'Pago em')}>
            <Typography variant="body2">
              {invoice.paidAt ? fDate(invoice.paidAt) : '—'}
            </Typography>
          </InvoiceRow>

          <Divider sx={{ borderStyle: 'dashed', my: 1 }} />

          <InvoiceRow label={tt('billing.paymentId', 'ID Asaas')}>
            <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="flex-end">
              <Typography
                variant="caption"
                sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}
              >
                {paymentId}
              </Typography>
              <IconButton
                size="small"
                onClick={handleCopyId}
                aria-label={tt('billing.invoiceCopyId', 'Copiar ID')}
              >
                <Iconify
                  width={16}
                  icon={copied ? 'eva:checkmark-fill' : 'solar:copy-bold'}
                />
              </IconButton>
            </Stack>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.invoicePlan', 'Plano')}>
            <Typography variant="body2" sx={{ textTransform: 'uppercase' }}>
              {planCode || '—'}
            </Typography>
          </InvoiceRow>

          <InvoiceRow label={tt('billing.invoicePeriod', 'Período cobrado')}>
            <Typography variant="body2">
              {periodStart || periodEnd
                ? `${periodStart ? fDate(periodStart) : '—'} → ${periodEnd ? fDate(periodEnd) : '—'}`
                : '—'}
            </Typography>
          </InvoiceRow>

          {legacyPlanNote && (
            <Typography variant="caption" color="text.secondary" sx={{ pt: 0.5 }}>
              {tt(
                'billing.invoiceLegacyPlanNote',
                'Plano atual (histórico não gravado nesta fatura)'
              )}
            </Typography>
          )}

          {invoice.invoiceUrl && (
            <>
              <Divider sx={{ borderStyle: 'dashed', my: 1 }} />
              <Button
                fullWidth
                variant="outlined"
                color="inherit"
                href={invoice.invoiceUrl}
                target="_blank"
                rel="noopener"
                startIcon={<Iconify icon="eva:external-link-fill" />}
              >
                {tt('billing.invoiceOpenPdf', 'Abrir PDF')}
              </Button>
            </>
          )}
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button variant="contained" onClick={onClose}>
          {tt('billing.close', 'Fechar')}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
