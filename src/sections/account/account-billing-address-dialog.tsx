import type { Enterprise } from 'src/api/firestore/platform';

import { z as zod } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import LoadingButton from '@mui/lab/LoadingButton';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';

import { useCepLookup } from 'src/hooks/use-cep-lookup';

import { formatCep, digitsOnly } from 'src/utils/br-docs';
import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { useTranslate } from 'src/locales';
import { updateEnterpriseSettings } from 'src/api/firestore/platform';

import { toast } from 'src/components/snackbar';
import { Form, Field } from 'src/components/hook-form';

import { resolveEffectiveBillingAddress } from 'src/sections/billing/billing-address';

import { extractCompanyBillingAddress } from './account-billing-new-card-dialog';

// ----------------------------------------------------------------------

const BillingAddressFormSchema = zod.object({
  sameAsCompany: zod.boolean(),
  name: zod.string().min(1, { message: 'Nome obrigatório' }),
  phone: zod.string().optional().or(zod.literal('')),
  zipCode: zod.string().optional().or(zod.literal('')),
  address: zod.string().optional().or(zod.literal('')),
  addressNumber: zod.string().optional().or(zod.literal('')),
  complement: zod.string().optional().or(zod.literal('')),
  neighborhood: zod.string().optional().or(zod.literal('')),
  city: zod.string().optional().or(zod.literal('')),
  state: zod.string().optional().or(zod.literal('')),
});

type BillingAddressFormValues = zod.infer<typeof BillingAddressFormSchema>;

type Props = {
  open: boolean;
  onClose: () => void;
  enterprise: Enterprise | null;
  enterpriseId: string;
};

function labelOrFallback(t: (key: string) => string, key: string, ptFallback: string): string {
  const value = t(key);
  return !value || value === key ? ptFallback : value;
}

function toFormValues(
  enterprise: Enterprise | null,
  sameAsCompany: boolean
): BillingAddressFormValues {
  const company = extractCompanyBillingAddress(enterprise);
  const source = sameAsCompany
    ? company
    : resolveEffectiveBillingAddress({
        billingAddressSameAsCompany: false,
        billingAddress: enterprise?.billingAddress,
        company,
      });

  return {
    sameAsCompany,
    name: source.name || company.name || '',
    phone: source.phone || company.phone || '',
    zipCode: formatCep(source.zipCode || ''),
    address: source.address || '',
    addressNumber: source.addressNumber || '',
    complement: source.complement || '',
    neighborhood: source.neighborhood || '',
    city: source.city || '',
    state: source.state || '',
  };
}

// ----------------------------------------------------------------------

export function AccountBillingAddressDialog({ open, onClose, enterprise, enterpriseId }: Props) {
  const { t } = useTranslate('common');

  const tt = useCallback(
    (key: string, ptFallback: string) => labelOrFallback(t, key, ptFallback),
    [t]
  );

  const initialSameAsCompany = enterprise?.billingAddressSameAsCompany !== false;

  const defaultValues = useMemo(
    () => toFormValues(enterprise, initialSameAsCompany),
    [enterprise, initialSameAsCompany]
  );

  const methods = useForm<BillingAddressFormValues>({
    mode: 'onSubmit',
    resolver: zodResolver(BillingAddressFormSchema),
    defaultValues,
  });

  const {
    reset,
    watch,
    setValue,
    handleSubmit,
    formState: { isSubmitting },
  } = methods;

  const sameAsCompany = watch('sameAsCompany');
  const zipCodeWatch = watch('zipCode') || '';

  useEffect(() => {
    if (!open) return;
    reset(toFormValues(enterprise, enterprise?.billingAddressSameAsCompany !== false));
  }, [open, enterprise, reset]);

  useEffect(() => {
    if (!open) return;
    const next = toFormValues(enterprise, sameAsCompany);
    setValue('name', next.name, { shouldDirty: true });
    setValue('phone', next.phone, { shouldDirty: true });
    setValue('zipCode', next.zipCode, { shouldDirty: true });
    setValue('address', next.address, { shouldDirty: true });
    setValue('addressNumber', next.addressNumber, { shouldDirty: true });
    setValue('complement', next.complement || '', { shouldDirty: true });
    setValue('neighborhood', next.neighborhood, { shouldDirty: true });
    setValue('city', next.city, { shouldDirty: true });
    setValue('state', next.state, { shouldDirty: true });
    // Only react to switch toggles while dialog is open (not enterprise snapshot churn).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sameAsCompany]);

  const { handleBlur: handleCepBlur } = useCepLookup({
    cep: zipCodeWatch,
    initialValue: sameAsCompany ? enterprise?.zipCode : enterprise?.billingAddress?.zipCode,
    onSuccess: (fields) => {
      setValue('zipCode', formatCep(fields.zipCode), { shouldDirty: true });
      if (fields.address) setValue('address', fields.address, { shouldDirty: true });
      if (fields.neighborhood) setValue('neighborhood', fields.neighborhood, { shouldDirty: true });
      if (fields.city) setValue('city', fields.city, { shouldDirty: true });
      if (fields.state) setValue('state', fields.state, { shouldDirty: true });
    },
  });

  const onSubmit = handleSubmit(async (data) => {
    try {
      if (data.sameAsCompany) {
        await updateEnterpriseSettings(enterpriseId, {
          billingAddressSameAsCompany: true,
          name: data.name,
          phone: data.phone || undefined,
          zipCode: digitsOnly(data.zipCode) || undefined,
          address: data.address || undefined,
          addressNumber: data.addressNumber || undefined,
          complement: data.complement || undefined,
          neighborhood: data.neighborhood || undefined,
          city: data.city || undefined,
          state: data.state || undefined,
        });
      } else {
        await updateEnterpriseSettings(enterpriseId, {
          billingAddressSameAsCompany: false,
          billingAddress: {
            name: data.name,
            phone: data.phone || '',
            zipCode: digitsOnly(data.zipCode),
            address: data.address || '',
            addressNumber: data.addressNumber || '',
            complement: data.complement || undefined,
            neighborhood: data.neighborhood || '',
            city: data.city || '',
            state: data.state || '',
          },
        });
      }
      toast.success(tt('billing.addressSaveSuccess', 'Endereço de cobrança atualizado'));
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(
        getFirebaseErrorMessage(error, tt('billing.addressSaveError', 'Não foi possível salvar o endereço'))
      );
    }
  });

  return (
    <Dialog fullWidth maxWidth="sm" open={open} onClose={isSubmitting ? undefined : onClose}>
      <Form methods={methods} onSubmit={onSubmit}>
        <DialogTitle>{tt('billing.billingAddressCard', 'Endereço de cobrança')}</DialogTitle>

        <DialogContent sx={{ overflow: 'unset' }}>
          <Stack spacing={2.5} sx={{ pt: 1 }}>
            <Field.Switch
              name="sameAsCompany"
              label={tt('billing.addressUseCompany', 'Usar endereço da empresa')}
            />

            <Box
              columnGap={2}
              rowGap={2.5}
              display="grid"
              gridTemplateColumns={{ xs: 'repeat(1, 1fr)', sm: 'repeat(2, 1fr)' }}
            >
              <Field.Text name="name" label={t('account.fields.companyName')} />
              <Field.Phone name="phone" label={t('account.fields.phone')} country="BR" />
            </Box>

            <Box
              columnGap={2}
              rowGap={2.5}
              display="grid"
              gridTemplateColumns={{ xs: 'repeat(1, 1fr)', sm: '1fr 2fr 1fr' }}
            >
              <Field.Text
                name="zipCode"
                label={t('account.fields.zipCode')}
                value={formatCep(zipCodeWatch)}
                onChange={(event) => {
                  setValue('zipCode', formatCep(event.target.value), { shouldDirty: true });
                }}
                onBlur={handleCepBlur}
              />
              <Field.Text name="address" label={t('account.fields.address')} />
              <Field.Text name="addressNumber" label={t('account.fields.addressNumber')} />
            </Box>

            <Box
              columnGap={2}
              rowGap={2.5}
              display="grid"
              gridTemplateColumns={{ xs: 'repeat(1, 1fr)', sm: 'repeat(2, 1fr)' }}
            >
              <Field.Text name="neighborhood" label={t('account.fields.neighborhood')} />
              <Field.Text name="complement" label={t('account.fields.complement')} />
              <Field.Text name="city" label={t('account.fields.city')} />
              <Field.Text name="state" label={t('account.fields.state')} />
            </Box>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button color="inherit" onClick={onClose} disabled={isSubmitting}>
            {t('billing.cancel')}
          </Button>
          <LoadingButton type="submit" variant="contained" loading={isSubmitting}>
            {t('account.saveSubmit')}
          </LoadingButton>
        </DialogActions>
      </Form>
    </Dialog>
  );
}
