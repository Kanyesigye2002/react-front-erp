import type { PlatformBillingSettings } from 'src/api/firestore/billing';

import { z as zod } from 'zod';
import { useForm } from 'react-hook-form';
import { useMemo, useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';

import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Divider from '@mui/material/Divider';
import Collapse from '@mui/material/Collapse';
import MenuItem from '@mui/material/MenuItem';
import CardHeader from '@mui/material/CardHeader';
import IconButton from '@mui/material/IconButton';
import LoadingButton from '@mui/lab/LoadingButton';

import { useBoolean } from 'src/hooks/use-boolean';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { useTranslate } from 'src/locales';
import { saveBillingSettings } from 'src/api/firestore/billing';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { Form, Field } from 'src/components/hook-form';

// ----------------------------------------------------------------------

const Schema = zod.object({
  graceDays: zod.coerce.number().min(0).max(90),
  asaasEnv: zod.enum(['sandbox', 'production']),
  asaasApiKey: zod.string().optional().or(zod.literal('')),
  asaasWebhookToken: zod.string().optional().or(zod.literal('')),
});

type SchemaType = zod.infer<typeof Schema>;

type Props = {
  current?: PlatformBillingSettings | null;
  onSaved?: (next: PlatformBillingSettings) => void;
};

// ----------------------------------------------------------------------

export function BillingSettingsForm({ current, onSaved }: Props) {
  const { t } = useTranslate('common');
  const open = useBoolean(true);

  const defaultValues = useMemo<SchemaType>(
    () => ({
      graceDays: current?.graceDays ?? 7,
      asaasEnv: current?.asaasEnv ?? 'sandbox',
      asaasApiKey: '',
      asaasWebhookToken: '',
    }),
    [current]
  );

  const methods = useForm<SchemaType>({
    resolver: zodResolver(Schema),
    defaultValues,
  });

  const {
    reset,
    handleSubmit,
    formState: { isSubmitting },
  } = methods;

  useEffect(() => {
    reset(defaultValues);
  }, [defaultValues, reset]);

  const onSubmit = handleSubmit(async (data) => {
    try {
      const next = await saveBillingSettings({
        graceDays: data.graceDays,
        asaasEnv: data.asaasEnv,
        asaasApiKey: data.asaasApiKey || undefined,
        asaasWebhookToken: data.asaasWebhookToken || undefined,
      });
      toast.success(t('billing.saveSuccess'));
      onSaved?.(next);
      reset({
        graceDays: next.graceDays,
        asaasEnv: next.asaasEnv,
        asaasApiKey: '',
        asaasWebhookToken: '',
      });
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, t('billing.saveError')));
    }
  });

  return (
    <Form methods={methods} onSubmit={onSubmit}>
      <Card>
        <CardHeader
          title="Cobrança Asaas"
          subheader="Credenciais, ambiente e prazo de carência para cobranças e webhooks de assinatura da plataforma."
          action={
            <Stack direction="row" spacing={1} alignItems="center">
              <Label
                variant="soft"
                color={current?.asaasApiKeyConfigured ? 'success' : 'warning'}
              >
                {current?.asaasApiKeyConfigured ? 'API Key configurada' : 'API Key pendente'}
              </Label>
              <Label
                variant="soft"
                color={current?.asaasWebhookTokenConfigured ? 'success' : 'warning'}
              >
                {current?.asaasWebhookTokenConfigured
                  ? 'Webhook token configurado'
                  : 'Webhook token pendente'}
              </Label>
              <IconButton onClick={open.onToggle}>
                <Iconify
                  icon={open.value ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'}
                />
              </IconButton>
            </Stack>
          }
          sx={{ mb: 3 }}
        />

        <Collapse in={open.value}>
          <Divider />
          <Stack spacing={2.5} sx={{ p: 3 }}>
            <Field.Text name="graceDays" label={t('billing.fields.graceDays')} type="number" />
            <Field.Select name="asaasEnv" label={t('billing.fields.asaasEnv')}>
              <MenuItem value="sandbox">sandbox</MenuItem>
              <MenuItem value="production">production</MenuItem>
            </Field.Select>
            <Field.Text
              name="asaasApiKey"
              label={t('billing.fields.asaasApiKey')}
              type="password"
              helperText="Deixe vazio para manter a chave atual"
            />
            <Field.Text
              name="asaasWebhookToken"
              label={t('billing.fields.asaasWebhookToken')}
              type="password"
              helperText="Deixe vazio para manter o token atual"
            />
            <Stack direction="row" justifyContent="flex-end">
              <LoadingButton type="submit" variant="contained" loading={isSubmitting}>
                {t('account.saveSubmit')}
              </LoadingButton>
            </Stack>
          </Stack>
        </Collapse>
      </Card>
    </Form>
  );
}
