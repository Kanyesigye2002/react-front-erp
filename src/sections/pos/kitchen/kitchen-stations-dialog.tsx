import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Alert from '@mui/material/Alert';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import DialogTitle from '@mui/material/DialogTitle';
import Autocomplete from '@mui/material/Autocomplete';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import FormControlLabel from '@mui/material/FormControlLabel';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { updateEnterpriseSettings } from 'src/api/firestore/platform';
import { listProductCategories } from 'src/api/firestore/product-categories';

import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

import {
  DEFAULT_KITCHEN_STATION,
  validateKitchenStations,
} from './kitchen-station-domain';

import type { KitchenStationConfig, KitchenStationEntryMode } from './kitchen-station-domain';

// ----------------------------------------------------------------------

const STATION_COLORS = [
  '#FF9800',
  '#8B5CF6',
  '#0284C7',
  '#22C55E',
  '#EF4444',
  '#EC4899',
];

const SLA_OPTIONS = [10, 15, 20, 30, 45, 60];

type Props = {
  open: boolean;
  onClose: () => void;
  enterpriseId: string;
  initialStations?: KitchenStationConfig[];
  initialSlaMinutes?: number;
  onSaved: (payload: {
    kitchenStations: KitchenStationConfig[];
    kitchenSlaMinutes: number;
  }) => void;
};

function makeStationId(): string {
  return `st_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function KitchenStationsDialog({
  open,
  onClose,
  enterpriseId,
  initialStations,
  initialSlaMinutes = 20,
  onSaved,
}: Props) {
  const [draft, setDraft] = useState<KitchenStationConfig[]>([]);
  const [slaMinutes, setSlaMinutes] = useState<number>(initialSlaMinutes);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSlaMinutes(initialSlaMinutes || 20);
    if (initialStations && initialStations.length > 0) {
      setDraft(initialStations.map((s) => ({ ...s, categoryNames: [...(s.categoryNames || [])] })));
    } else {
      setDraft([{ ...DEFAULT_KITCHEN_STATION, id: makeStationId() }]);
    }
  }, [open, initialStations, initialSlaMinutes]);

  useEffect(() => {
    if (!open || !enterpriseId) return;
    listProductCategories(enterpriseId)
      .then((rows) => {
        setCategoryOptions(rows.map((r) => r.name).filter(Boolean));
      })
      .catch(() => {
        setCategoryOptions([]);
      });
  }, [open, enterpriseId]);

  const handleAddStation = () => {
    const color = STATION_COLORS[draft.length % STATION_COLORS.length];
    setDraft((prev) => [
      ...prev,
      {
        id: makeStationId(),
        name: `Praça ${prev.length + 1}`,
        color,
        entryMode: 'categories',
        categoryNames: [],
        nextStationId: null,
        active: true,
        sortOrder: prev.length,
      },
    ]);
  };

  const handleUpdate = (id: string, patch: Partial<KitchenStationConfig>) => {
    setDraft((prev) => prev.map((st) => (st.id === id ? { ...st, ...patch } : st)));
  };

  const handleRemove = (id: string) => {
    setDraft((prev) =>
      prev
        .filter((st) => st.id !== id)
        .map((st, idx) => ({
          ...st,
          nextStationId: st.nextStationId === id ? null : st.nextStationId,
          sortOrder: idx,
        }))
    );
  };

  const handleSave = async () => {
    const normalized = draft.map((st, idx) => ({
      ...st,
      name: st.name.trim(),
      sortOrder: idx,
      categoryNames: st.entryMode === 'categories' ? st.categoryNames : [],
    }));

    if (normalized.length > 0) {
      const validation = validateKitchenStations(normalized);
      if (!validation.valid) {
        toast.error(validation.error || 'Configuração de praças inválida.');
        return;
      }
    }

    setSaving(true);
    try {
      await updateEnterpriseSettings(enterpriseId, {
        kitchenStations: normalized,
        kitchenSlaMinutes: slaMinutes,
      });
      onSaved({ kitchenStations: normalized, kitchenSlaMinutes: slaMinutes });
      toast.success('Configurações da cozinha salvas com sucesso!');
      onClose();
    } catch (error) {
      toast.error(getFirebaseErrorMessage(error, 'Não foi possível salvar as configurações.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ pb: 1.5 }}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Stack direction="row" alignItems="center" spacing={1}>
            <Iconify icon="solar:settings-bold-duotone" width={24} color="primary.main" />
            <Typography variant="h6">Configuração da Cozinha (KDS e Praças)</Typography>
          </Stack>
          <Button
            variant="soft"
            startIcon={<Iconify icon="mingcute:add-line" />}
            onClick={handleAddStation}
          >
            Nova praça
          </Button>
        </Stack>
      </DialogTitle>

      <DialogContent dividers>
        <Stack spacing={2.5} sx={{ pt: 0.5 }}>
          {/* Meta SLA */}
          <Card variant="outlined" sx={{ p: 2.5 }}>
            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              justifyContent="space-between"
            >
              <Box>
                <Typography variant="subtitle1">Meta SLA de preparo</Typography>
                <Typography variant="body2" color="text.secondary">
                  Define o tempo alvo usado no semáforo de atraso do KDS e dos monitores da cozinha.
                </Typography>
              </Box>

              <TextField
                select
                label="Meta SLA"
                value={slaMinutes}
                onChange={(e) => setSlaMinutes(Number(e.target.value))}
                sx={{ minWidth: 160 }}
              >
                {SLA_OPTIONS.map((min) => (
                  <MenuItem key={min} value={min}>
                    {min} minutos
                  </MenuItem>
                ))}
              </TextField>
            </Stack>
          </Card>

          <Alert severity="info" variant="outlined">
            Cada praça é um monitor da cozinha: escolha quais categorias caem nela e para onde o
            pedido vai ao clicar em <strong>Concluir</strong> (outra praça como{' '}
            <strong>Expedição</strong> ou direto para <strong>Pronto</strong>). O gestor de pedidos
            continua mostrando apenas <strong>Em preparo</strong> e <strong>Pronto</strong>.
          </Alert>

          {draft.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>
              Nenhuma praça configurada — o sistema usará a praça padrão &quot;Cozinha&quot; com
              todos os itens.
            </Typography>
          ) : (
            draft.map((station) => {
              const targetOptions = draft.filter((other) => other.id !== station.id && other.active);

              return (
                <Card key={station.id} variant="outlined" sx={{ p: 2.5 }}>
                  <Stack spacing={2.5}>
                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={2}
                      alignItems={{ xs: 'stretch', sm: 'center' }}
                    >
                      <TextField
                        label="Nome da praça"
                        value={station.name}
                        onChange={(e) => handleUpdate(station.id, { name: e.target.value })}
                        placeholder="Ex.: Cozinha, Açaí, Expedição"
                        sx={{ flex: 1 }}
                      />

                      <Stack direction="row" spacing={0.75} alignItems="center">
                        {STATION_COLORS.map((hex) => (
                          <Box
                            key={hex}
                            onClick={() => handleUpdate(station.id, { color: hex })}
                            sx={{
                              width: 24,
                              height: 24,
                              borderRadius: '50%',
                              bgcolor: hex,
                              cursor: 'pointer',
                              border: (theme) =>
                                station.color === hex
                                  ? `2px solid ${theme.vars.palette.text.primary}`
                                  : '2px solid transparent',
                              boxShadow: (theme) =>
                                station.color === hex
                                  ? `0 0 0 2px ${theme.vars.palette.background.paper} inset`
                                  : 'none',
                            }}
                          />
                        ))}
                      </Stack>

                      <FormControlLabel
                        control={
                          <Switch
                            checked={station.active}
                            onChange={(e) => handleUpdate(station.id, { active: e.target.checked })}
                          />
                        }
                        label="Ativa"
                        sx={{ m: 0 }}
                      />

                      <IconButton
                        color="error"
                        onClick={() => handleRemove(station.id)}
                        aria-label="Remover praça"
                      >
                        <Iconify icon="solar:trash-bin-trash-bold" width={20} />
                      </IconButton>
                    </Stack>

                    <Divider sx={{ borderStyle: 'dashed' }} />

                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                      <TextField
                        select
                        label="O que entra nesta praça"
                        value={station.entryMode}
                        onChange={(e) =>
                          handleUpdate(station.id, {
                            entryMode: e.target.value as KitchenStationEntryMode,
                          })
                        }
                        sx={{ flex: 1 }}
                      >
                        <MenuItem value="all">Todos os itens do pedido</MenuItem>
                        <MenuItem value="categories">Categorias específicas</MenuItem>
                        <MenuItem value="handoff_only">
                          Somente encaminhados de outra praça (Ex.: Expedição)
                        </MenuItem>
                      </TextField>

                      <TextField
                        select
                        label="Ao concluir, vai para"
                        value={station.nextStationId || ''}
                        onChange={(e) =>
                          handleUpdate(station.id, {
                            nextStationId: e.target.value ? e.target.value : null,
                          })
                        }
                        sx={{ flex: 1 }}
                      >
                        <MenuItem value="">Pronto (finaliza preparo)</MenuItem>
                        {targetOptions.map((target) => (
                          <MenuItem key={target.id} value={target.id}>
                            Praça: {target.name}
                          </MenuItem>
                        ))}
                      </TextField>
                    </Stack>

                    {station.entryMode === 'categories' && (
                      <Autocomplete
                        multiple
                        freeSolo
                        options={categoryOptions}
                        value={station.categoryNames}
                        onChange={(_, values) =>
                          handleUpdate(station.id, {
                            categoryNames: values.map((v) => String(v).trim()).filter(Boolean),
                          })
                        }
                        renderTags={(value, getTagProps) =>
                          value.map((option, idx) => (
                            <Chip
                              {...getTagProps({ index: idx })}
                              key={option}
                              size="small"
                              label={option}
                            />
                          ))
                        }
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label="Categorias atendidas por esta praça"
                            placeholder="Selecione ou digite categorias..."
                          />
                        )}
                      />
                    )}
                  </Stack>
                </Card>
              );
            })
          )}
        </Stack>
      </DialogContent>

      <DialogActions>
        <Button onClick={onClose} color="inherit">
          Cancelar
        </Button>
        <LoadingButton variant="contained" loading={saving} onClick={handleSave}>
          Salvar configurações
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
}
