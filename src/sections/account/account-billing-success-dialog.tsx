import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';

import { fDate } from 'src/utils/format-time';

import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  planName: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  onContinue: () => void;
  title: string;
  continueLabel: string;
  periodLabel: string;
};

export function AccountBillingSuccessDialog({
  open,
  planName,
  periodStart,
  periodEnd,
  onContinue,
  title,
  continueLabel,
  periodLabel,
}: Props) {
  return (
    <Dialog open={open} maxWidth="xs" fullWidth onClose={onContinue}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        <Stack alignItems="center" spacing={2} sx={{ py: 2 }}>
          <Iconify icon="solar:check-circle-bold" width={64} sx={{ color: 'success.main' }} />
          <Typography variant="h6">{planName}</Typography>
          {(periodStart || periodEnd) && (
            <Typography variant="body2" color="text.secondary">
              {periodLabel}: {periodStart ? fDate(periodStart) : '—'} →{' '}
              {periodEnd ? fDate(periodEnd) : '—'}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="contained" onClick={onContinue}>
          {continueLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
