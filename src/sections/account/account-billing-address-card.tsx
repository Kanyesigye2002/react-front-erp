import type { CardProps } from '@mui/material/Card';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Paper from '@mui/material/Paper';
import Button from '@mui/material/Button';
import CardHeader from '@mui/material/CardHeader';
import Typography from '@mui/material/Typography';

import { useTranslate } from 'src/locales';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type Props = CardProps & {
  addressLine: string;
  billingName?: string;
  billingPhone?: string;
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
  billingName,
  billingPhone,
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
  const selectLabel = labelOrFallback(
    t,
    'billing.selectBillingAddress',
    'Cadastrar ou selecionar endereço'
  );

  return (
    <Card sx={{ my: 3, ...sx }} {...other}>
      <CardHeader
        title={title}
        action={
          canEdit ? (
            <Button
              size="small"
              color="primary"
              startIcon={<Iconify icon="mingcute:add-line" />}
              onClick={onEdit}
            >
              {editLabel}
            </Button>
          ) : undefined
        }
      />

      <Stack spacing={2.5} sx={{ p: 3 }}>
        <Paper
          variant="outlined"
          onClick={canEdit ? onEdit : undefined}
          sx={{
            p: 2,
            minWidth: 0,
            overflow: 'hidden',
            cursor: canEdit ? 'pointer' : 'default',
            borderWidth: 2,
            borderColor: 'primary.main',
          }}
        >
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Iconify icon="solar:map-point-bold" width={28} sx={{ flexShrink: 0 }} />
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <Typography variant="subtitle2" noWrap>
                  {billingName || selectLabel}
                </Typography>
                <Label color={sameAsCompany ? 'info' : 'warning'} variant="soft">
                  {chipLabel}
                </Label>
              </Stack>
              <Typography variant="caption" color="text.secondary" display="block" noWrap>
                {addressLine || '—'}
              </Typography>
              {billingPhone ? (
                <Typography variant="caption" color="text.secondary" display="block" noWrap>
                  {billingPhone}
                </Typography>
              ) : null}
            </Box>
            {canEdit && (
              <Iconify
                width={18}
                icon="eva:arrow-ios-downward-fill"
                sx={{ color: 'text.secondary', flexShrink: 0 }}
              />
            )}
          </Stack>
        </Paper>
      </Stack>
    </Card>
  );
}
