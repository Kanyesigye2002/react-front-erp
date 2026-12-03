import type { CardProps } from '@mui/material/Card';

import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import CardHeader from '@mui/material/CardHeader';
import Typography from '@mui/material/Typography';

import { useTranslate } from 'src/locales';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type Props = CardProps & {
  addressLine: string;
  sameAsCompany: boolean;
  canEdit: boolean;
  onEdit: () => void;
};

function labelOrFallback(t: (key: string) => string, key: string, ptFallback: string): string {
  const value = t(key);
  return !value || value === key ? ptFallback : value;
}

export function AccountBillingAddressCard({
  addressLine,
  sameAsCompany,
  canEdit,
  onEdit,
  sx,
  ...other
}: Props) {
  const { t } = useTranslate('common');

  const title = labelOrFallback(t, 'billing.billingAddressCard', 'Endereço de cobrança');
  const chipLabel = sameAsCompany
    ? labelOrFallback(t, 'billing.addressSameAsCompany', 'Mesmo da empresa')
    : labelOrFallback(t, 'billing.addressBillingOnly', 'Só cobrança');
  const editLabel = labelOrFallback(t, 'billing.addressEdit', 'Editar');

  return (
    <Card sx={{ my: 3, ...sx }} {...other}>
      <CardHeader
        title={title}
        action={
          <Stack direction="row" spacing={1} alignItems="center">
            <Label color={sameAsCompany ? 'info' : 'warning'} variant="soft">
              {chipLabel}
            </Label>
            {canEdit && (
              <Button
                size="small"
                color="primary"
                startIcon={<Iconify icon="solar:pen-bold" />}
                onClick={onEdit}
              >
                {editLabel}
              </Button>
            )}
          </Stack>
        }
      />

      <Stack spacing={1} sx={{ px: 3, pb: 3 }}>
        <Typography variant="body2" sx={{ color: addressLine ? 'text.primary' : 'text.secondary' }}>
          {addressLine || '—'}
        </Typography>
      </Stack>
    </Card>
  );
}
