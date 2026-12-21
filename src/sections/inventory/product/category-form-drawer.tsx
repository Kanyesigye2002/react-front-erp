import type {
  ProductCategory,
  ProductCategoryModel,
  ProductCategoryDeliveryStatus,
} from 'src/api/firestore/product-categories';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import Collapse from '@mui/material/Collapse';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import InputLabel from '@mui/material/InputLabel';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import FormControl from '@mui/material/FormControl';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import {
  createProductCategory,
  updateProductCategory,
} from 'src/api/firestore/product-categories';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  enterpriseId: string;
  category: ProductCategory | null;
  existingNames: string[];
  onSaved: (saved: ProductCategory) => void;
};

const MODEL_OPTIONS: { value: ProductCategoryModel; label: string; description: string }[] = [
  {
    value: 'standard',
    label: 'Padrão',
    description: 'Produtos com preço próprio, como lanches e bebidas',
  },
  {
    value: 'pizza',
    label: 'Pizza',
    description: 'Sabores com tamanhos, bordas e massas',
  },
];

const DELIVERY_STATUS_OPTIONS: {
  value: ProductCategoryDeliveryStatus;
  label: string;
  color: 'success' | 'warning' | 'error';
}[] = [
  { value: 'active', label: 'Ativo', color: 'success' },
  { value: 'out_of_stock', label: 'Em falta', color: 'warning' },
  { value: 'inactive', label: 'Inativo', color: 'error' },
];

const WEEKDAY_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: 'Dom' },
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
];

const ALL_WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

// ----------------------------------------------------------------------

export function CategoryFormDrawer({
  open,
  onClose,
  enterpriseId,
  category,
  existingNames,
  onSaved,
}: Props) {
  const isEdit = Boolean(category);

  const [model, setModel] = useState<ProductCategoryModel>('standard');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [deliveryStatus, setDeliveryStatus] = useState<ProductCategoryDeliveryStatus>('active');
  const [requireAdvanceScheduling, setRequireAdvanceScheduling] = useState(false);
  const [allowPromotion, setAllowPromotion] = useState(true);
  const [restrictHours, setRestrictHours] = useState(false);
  const [availableDays, setAvailableDays] = useState<number[]>(ALL_WEEKDAYS);
  const [availableFrom, setAvailableFrom] = useState('18:00');
  const [availableTo, setAvailableTo] = useState('23:00');
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;

    if (category) {
      setModel(category.model ?? 'standard');
      setName(category.name ?? '');
      setDeliveryStatus(category.deliveryStatus ?? (category.active ? 'active' : 'inactive'));
      setRequireAdvanceScheduling(category.requireAdvanceScheduling === true);
      setAllowPromotion(category.allowPromotion !== false);
      setRestrictHours(category.restrictHours === true);
      setAvailableDays(
        category.availableDays && category.availableDays.length > 0
          ? category.availableDays
          : ALL_WEEKDAYS
      );
      setAvailableFrom(category.availableFrom || '18:00');
      setAvailableTo(category.availableTo || '23:00');
    } else {
      setModel('standard');
      setName('');
      setDeliveryStatus('active');
      setRequireAdvanceScheduling(false);
      setAllowPromotion(true);
      setRestrictHours(false);
      setAvailableDays(ALL_WEEKDAYS);
      setAvailableFrom('18:00');
      setAvailableTo('23:00');
    }

    setNameError(null);
    setScheduleError(null);
  }, [open, category]);

  const handleClose = () => {
    if (saving) return;
    onClose();
  };

  const handleToggleDay = (day: number) => {
    setAvailableDays((prev) => {
      const next = prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day];
      return next.sort((a, b) => a - b);
    });
    if (scheduleError) setScheduleError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Informe o nome da categoria.');
      return;
    }

    const currentLower = category?.name.trim().toLowerCase();
    const isDuplicate = existingNames.some((existing) => {
      const normalized = existing.trim().toLowerCase();
      if (currentLower && normalized === currentLower) return false;
      return normalized === trimmedName.toLowerCase();
    });

    if (isDuplicate) {
      setNameError('Já existe uma categoria com este nome.');
      return;
    }

    if (restrictHours) {
      if (availableDays.length === 0) {
        setScheduleError('Selecione pelo menos um dia da semana.');
        return;
      }
      if (!availableFrom || !availableTo) {
        setScheduleError('Informe o horário de início e fim.');
        return;
      }
    }

    setNameError(null);
    setScheduleError(null);
    setSaving(true);

    try {
      const active = deliveryStatus === 'active';

      if (category) {
        await updateProductCategory(enterpriseId, category.id, {
          name: trimmedName,
          model,
          deliveryStatus,
          active,
          requireAdvanceScheduling,
          allowPromotion,
          restrictHours,
          availableDays: restrictHours ? availableDays : category.availableDays,
          availableFrom: restrictHours ? availableFrom : category.availableFrom,
          availableTo: restrictHours ? availableTo : category.availableTo,
        });

        const updated: ProductCategory = {
          ...category,
          name: trimmedName,
          model,
          deliveryStatus,
          active,
          requireAdvanceScheduling,
          allowPromotion,
          restrictHours,
          availableDays: restrictHours ? availableDays : category.availableDays,
          availableFrom: restrictHours ? availableFrom : category.availableFrom,
          availableTo: restrictHours ? availableTo : category.availableTo,
          updatedAt: new Date().toISOString(),
        };

        toast.success('Categoria atualizada com sucesso!');
        onSaved(updated);
        onClose();
      } else {
        const created = await createProductCategory(enterpriseId, {
          name: trimmedName,
          model,
          deliveryStatus,
          active,
          requireAdvanceScheduling,
          allowPromotion,
          restrictHours,
          availableDays: restrictHours ? availableDays : undefined,
          availableFrom: restrictHours ? availableFrom : undefined,
          availableTo: restrictHours ? availableTo : undefined,
          sortOrder: existingNames.length,
        });

        toast.success('Categoria criada com sucesso!');
        onSaved(created);
        onClose();
      }
    } catch (error) {
      console.error(error);
      toast.error(
        getFirebaseErrorMessage(
          error,
          isEdit ? 'Erro ao atualizar categoria' : 'Erro ao criar categoria'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  const renderStatusLabel = (value: ProductCategoryDeliveryStatus) => {
    const option =
      DELIVERY_STATUS_OPTIONS.find((item) => item.value === value) ?? DELIVERY_STATUS_OPTIONS[0];
    return (
      <Label variant="soft" color={option.color}>
        {option.label}
      </Label>
    );
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={handleClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 500 },
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      {/* Header */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ px: 2.5, py: 2, flexShrink: 0 }}
      >
        <Stack spacing={0.25}>
          <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
            Categoria
          </Typography>
          <Typography variant="h6">
            {isEdit ? 'Editar categoria' : 'Nova categoria'}
          </Typography>
        </Stack>

        <IconButton onClick={handleClose} disabled={saving} aria-label="Fechar">
          <Iconify icon="mingcute:close-line" />
        </IconButton>
      </Stack>

      <Divider />

      {/* Form Body + Sticky Footer */}
      <Box
        component="form"
        onSubmit={handleSubmit}
        sx={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      >
        <Stack spacing={2.5} sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
          {/* Modelo */}
          <FormControl fullWidth>
            <InputLabel id="category-model-label">Modelo</InputLabel>
            <Select
              labelId="category-model-label"
              label="Modelo"
              value={model}
              onChange={(e) => setModel(e.target.value as ProductCategoryModel)}
              disabled={saving}
              renderValue={(selected) =>
                MODEL_OPTIONS.find((opt) => opt.value === selected)?.label ?? 'Padrão'
              }
            >
              {MODEL_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value} sx={{ py: 1.25 }}>
                  <Stack spacing={0.25} sx={{ whiteSpace: 'normal' }}>
                    <Typography variant="subtitle2">{option.label}</Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {option.description}
                    </Typography>
                  </Stack>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {/* Nome */}
          <TextField
            fullWidth
            required
            label="Nome"
            placeholder="Ex.: Açaí no Copo, Bebidas, Combos"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            error={Boolean(nameError)}
            helperText={nameError}
            disabled={saving}
          />

          {/* Status no delivery */}
          <FormControl fullWidth>
            <InputLabel id="category-delivery-status-label">Status no delivery</InputLabel>
            <Select
              labelId="category-delivery-status-label"
              label="Status no delivery"
              value={deliveryStatus}
              onChange={(e) => setDeliveryStatus(e.target.value as ProductCategoryDeliveryStatus)}
              disabled={saving}
              renderValue={(selected) => renderStatusLabel(selected as ProductCategoryDeliveryStatus)}
            >
              {DELIVERY_STATUS_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  <Label variant="soft" color={option.color}>
                    {option.label}
                  </Label>
                </MenuItem>
              ))}
            </Select>
          </FormControl>

          {/* Setting 1: Agendamento prévio obrigatório */}
          <Box
            sx={{
              p: 2,
              borderRadius: 1.5,
              border: (theme) => `1px solid ${theme.palette.divider}`,
            }}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Stack spacing={0.5} sx={{ flex: 1 }}>
                <Typography variant="subtitle2">Agendamento prévio obrigatório</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Tempo extra para produzir os produtos desta categoria
                </Typography>
              </Stack>

              <Switch
                checked={requireAdvanceScheduling}
                onChange={(e) => setRequireAdvanceScheduling(e.target.checked)}
                disabled={saving}
              />
            </Stack>
          </Box>

          {/* Setting 2: Permitir divulgação */}
          <Box
            sx={{
              p: 2,
              borderRadius: 1.5,
              border: (theme) => `1px solid ${theme.palette.divider}`,
            }}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Stack spacing={0.5} sx={{ flex: 1 }}>
                <Typography variant="subtitle2">Permitir divulgação</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Os produtos desta categoria podem aparecer nos anúncios e nas divulgações da loja
                </Typography>
              </Stack>

              <Switch
                checked={allowPromotion}
                onChange={(e) => setAllowPromotion(e.target.checked)}
                disabled={saving}
              />
            </Stack>
          </Box>

          {/* Setting 3: Só em alguns horários */}
          <Box
            sx={{
              p: 2,
              borderRadius: 1.5,
              border: (theme) => `1px solid ${theme.palette.divider}`,
            }}
          >
            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Stack spacing={0.5} sx={{ flex: 1 }}>
                <Typography variant="subtitle2">Só em alguns horários</Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  A categoria aparece no cardápio só nos dias e horários escolhidos
                </Typography>
              </Stack>

              <Switch
                checked={restrictHours}
                onChange={(e) => {
                  setRestrictHours(e.target.checked);
                  if (!e.target.checked) setScheduleError(null);
                }}
                disabled={saving}
              />
            </Stack>

            <Collapse in={restrictHours} unmountOnExit>
              <Stack spacing={2} sx={{ pt: 2, mt: 2, borderTop: (theme) => `1px dashed ${theme.palette.divider}` }}>
                <Stack spacing={1}>
                  <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                    Dias da semana
                  </Typography>
                  <Stack direction="row" flexWrap="wrap" gap={0.75}>
                    {WEEKDAY_OPTIONS.map((day) => {
                      const selected = availableDays.includes(day.value);
                      return (
                        <Chip
                          key={day.value}
                          label={day.label}
                          size="small"
                          clickable
                          disabled={saving}
                          color={selected ? 'primary' : 'default'}
                          variant={selected ? 'filled' : 'outlined'}
                          onClick={() => handleToggleDay(day.value)}
                        />
                      );
                    })}
                  </Stack>
                </Stack>

                <Stack direction="row" spacing={1.5}>
                  <TextField
                    fullWidth
                    size="small"
                    type="time"
                    label="Início"
                    value={availableFrom}
                    onChange={(e) => {
                      setAvailableFrom(e.target.value);
                      if (scheduleError) setScheduleError(null);
                    }}
                    disabled={saving}
                    InputLabelProps={{ shrink: true }}
                  />
                  <TextField
                    fullWidth
                    size="small"
                    type="time"
                    label="Fim"
                    value={availableTo}
                    onChange={(e) => {
                      setAvailableTo(e.target.value);
                      if (scheduleError) setScheduleError(null);
                    }}
                    disabled={saving}
                    InputLabelProps={{ shrink: true }}
                  />
                </Stack>

                {scheduleError && (
                  <Typography variant="caption" color="error">
                    {scheduleError}
                  </Typography>
                )}
              </Stack>
            </Collapse>
          </Box>
        </Stack>

        <Divider />

        {/* Sticky Footer */}
        <Stack
          direction="row"
          spacing={1.5}
          justifyContent="flex-end"
          sx={{ p: 2.5, flexShrink: 0, bgcolor: 'background.paper' }}
        >
          <Button variant="outlined" color="inherit" onClick={handleClose} disabled={saving}>
            Cancelar
          </Button>
          <LoadingButton type="submit" variant="contained" color="primary" loading={saving}>
            Salvar categoria
          </LoadingButton>
        </Stack>
      </Box>
    </Drawer>
  );
}
