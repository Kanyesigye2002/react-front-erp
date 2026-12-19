import type { Product } from 'src/api/firestore/products';
import type { ComplementGroup } from 'src/api/firestore/product-complements';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import Skeleton from '@mui/material/Skeleton';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import InputAdornment from '@mui/material/InputAdornment';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import {
  listComplementGroups,
  createComplementGroup,
  updateComplementGroup,
  deleteComplementGroup,
} from 'src/api/firestore/product-complements';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { EmptyContent } from 'src/components/empty-content';
import { ConfirmDialog } from 'src/components/custom-dialog';

import { ComplementFormDrawer } from './complement-form-drawer';
import { formatComplementRuleSummary } from './complement-rules';

// ----------------------------------------------------------------------

type Props = {
  enterpriseId: string;
  products: Product[];
  createTrigger?: number;
};

function generateClonedOptionId(index: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `opt-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
}

// ----------------------------------------------------------------------

export function ComplementListPanel({ enterpriseId, products, createTrigger = 0 }: Props) {
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState<ComplementGroup[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ComplementGroup | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ComplementGroup | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const lastTriggerRef = useRef(createTrigger);

  const loadGroups = useCallback(async () => {
    if (!enterpriseId) {
      setGroups([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      setGroups(await listComplementGroups(enterpriseId));
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao carregar complementos'));
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [enterpriseId]);

  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  const handleOpenCreate = useCallback(() => {
    setEditingGroup(null);
    setDrawerOpen(true);
  }, []);

  useEffect(() => {
    if (createTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = createTrigger;
      handleOpenCreate();
    }
  }, [createTrigger, handleOpenCreate]);

  const handleOpenEdit = (group: ComplementGroup) => {
    setEditingGroup(group);
    setDrawerOpen(true);
  };

  const handleSaved = (saved: ComplementGroup) => {
    setGroups((prev) => {
      const exists = prev.some((g) => g.id === saved.id);
      if (exists) {
        return prev.map((g) => (g.id === saved.id ? saved : g));
      }
      return [...prev, saved];
    });
  };

  const handleToggleActive = async (group: ComplementGroup, nextActive: boolean) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === group.id ? { ...g, active: nextActive } : g))
    );

    try {
      await updateComplementGroup(enterpriseId, group.id, { active: nextActive });
      toast.success(
        nextActive ? 'Complemento ativado no delivery.' : 'Complemento pausado no delivery.'
      );
    } catch (error) {
      console.error(error);
      setGroups((prev) =>
        prev.map((g) => (g.id === group.id ? { ...g, active: group.active } : g))
      );
      toast.error(getFirebaseErrorMessage(error, 'Erro ao alterar status do complemento'));
    }
  };

  const handleDuplicate = async (group: ComplementGroup) => {
    setDuplicatingId(group.id);
    try {
      const created = await createComplementGroup(enterpriseId, {
        name: `${group.name} (cópia)`,
        active: group.active,
        pricingMode: group.pricingMode,
        uniformPrice: group.uniformPrice,
        required: group.required,
        allowMultiple: group.allowMultiple,
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
        allowRepeat: group.allowRepeat,
        options: group.options.map((opt, idx) => ({
          ...opt,
          id: generateClonedOptionId(idx),
        })),
        productIds: [...group.productIds],
        sortOrder: groups.length,
      });
      setGroups((prev) => [...prev, created]);
      toast.success('Complemento duplicado com sucesso!');
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao duplicar complemento'));
    } finally {
      setDuplicatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteComplementGroup(enterpriseId, deleteTarget.id);
      setGroups((prev) => prev.filter((g) => g.id !== deleteTarget.id));
      toast.success('Complemento excluído com sucesso!');
      setDeleteTarget(null);
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao excluir complemento'));
    } finally {
      setDeleting(false);
    }
  };

  const filteredGroups = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return groups;

    return groups.filter(
      (group) =>
        group.name.toLowerCase().includes(term) ||
        group.options.some((opt) => opt.name.toLowerCase().includes(term))
    );
  }, [groups, searchQuery]);

  return (
    <>
      <Card>
        {/* Top Toolbar */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={2}
          alignItems={{ xs: 'stretch', sm: 'center' }}
          justifyContent="space-between"
          sx={{ p: 2.5 }}
        >
          <TextField
            size="small"
            fullWidth
            placeholder="Buscar complemento ou opção"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            sx={{ maxWidth: { sm: 380 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Iconify icon="eva:search-fill" sx={{ color: 'text.disabled' }} />
                </InputAdornment>
              ),
            }}
          />

          <Button
            variant="contained"
            startIcon={<Iconify icon="mingcute:add-line" />}
            onClick={handleOpenCreate}
            sx={{ flexShrink: 0 }}
          >
            Novo complemento
          </Button>
        </Stack>

        <Divider />

        {/* List / Loading / Empty */}
        {loading ? (
          <Stack divider={<Divider />} sx={{ p: 2.5 }} spacing={2}>
            {[...Array(4)].map((_, index) => (
              <Stack
                key={index}
                direction="row"
                alignItems="center"
                spacing={2}
                sx={{ py: 0.75 }}
              >
                <Skeleton animation="wave" variant="rounded" width={42} height={24} />
                <Stack spacing={0.75} sx={{ flex: 1 }}>
                  <Skeleton animation="wave" variant="text" width="38%" height={22} />
                  <Skeleton animation="wave" variant="text" width="65%" height={18} />
                  <Skeleton animation="wave" variant="text" width="45%" height={16} />
                </Stack>
                <Skeleton animation="wave" variant="rounded" width={92} height={24} />
                <Skeleton animation="wave" variant="circular" width={32} height={32} />
              </Stack>
            ))}
          </Stack>
        ) : filteredGroups.length === 0 ? (
          <Box sx={{ py: 8 }}>
            <EmptyContent
              title={
                searchQuery.trim()
                  ? 'Nenhum complemento encontrado'
                  : 'Nenhum complemento cadastrado'
              }
              description={
                searchQuery.trim()
                  ? 'Tente buscar por outro nome de grupo ou opção.'
                  : 'Crie grupos de adicionais e acompanhamentos para vincular aos seus produtos.'
              }
              action={
                !searchQuery.trim() ? (
                  <Button
                    variant="contained"
                    startIcon={<Iconify icon="mingcute:add-line" />}
                    onClick={handleOpenCreate}
                    sx={{ mt: 2 }}
                  >
                    Novo complemento
                  </Button>
                ) : undefined
              }
            />
          </Box>
        ) : (
          <>
            <Stack divider={<Divider />}>
              {filteredGroups.map((group) => {
                const optionsPreview = group.options.map((opt) => opt.name).join(', ');
                const linkedCount = group.productIds.length;

                return (
                  <Stack
                    key={group.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={2}
                    onClick={() => handleOpenEdit(group)}
                    sx={{
                      px: 2.5,
                      py: 2,
                      cursor: 'pointer',
                      transition: (theme) => theme.transitions.create('background-color'),
                      '&:hover': { bgcolor: 'action.hover' },
                    }}
                  >
                    <Tooltip
                      title={
                        group.active ? 'Ativo no delivery (clique para pausar)' : 'Pausado no delivery'
                      }
                    >
                      <Switch
                        checked={group.active}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => handleToggleActive(group, e.target.checked)}
                      />
                    </Tooltip>

                    <Stack spacing={0.25} sx={{ minWidth: 0, flex: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
                          {group.name}
                        </Typography>

                        {!group.active && (
                          <Label variant="soft" color="warning">
                            Pausado
                          </Label>
                        )}
                      </Stack>

                      <Typography variant="body2" color="text.secondary" noWrap>
                        {optionsPreview || 'Nenhuma opção cadastrada'}
                      </Typography>

                      <Typography variant="caption" color="text.secondary">
                        {formatComplementRuleSummary(group)}
                      </Typography>
                    </Stack>

                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      onClick={(e) => e.stopPropagation()}
                      sx={{ flexShrink: 0, alignSelf: { xs: 'flex-end', sm: 'center' } }}
                    >
                      <Label variant="soft" color={linkedCount > 0 ? 'info' : 'default'}>
                        {linkedCount} {linkedCount === 1 ? 'produto' : 'produtos'}
                      </Label>

                      <Tooltip title="Editar">
                        <IconButton size="small" onClick={() => handleOpenEdit(group)}>
                          <Iconify icon="solar:pen-bold" width={18} />
                        </IconButton>
                      </Tooltip>

                      <Tooltip title="Duplicar">
                        <IconButton
                          size="small"
                          disabled={duplicatingId === group.id}
                          onClick={() => handleDuplicate(group)}
                        >
                          <Iconify icon="solar:copy-bold" width={18} />
                        </IconButton>
                      </Tooltip>

                      <Tooltip title="Excluir">
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => setDeleteTarget(group)}
                        >
                          <Iconify icon="solar:trash-bin-trash-bold" width={18} />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                );
              })}
            </Stack>

            <Divider />

            <Box sx={{ p: 2, display: 'flex', justifyContent: 'flex-start' }}>
              <Button
                variant="outlined"
                color="inherit"
                startIcon={<Iconify icon="mingcute:add-line" />}
                onClick={handleOpenCreate}
              >
                Novo complemento
              </Button>
            </Box>
          </>
        )}
      </Card>

      <ComplementFormDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        enterpriseId={enterpriseId}
        group={editingGroup}
        products={products}
        onSaved={handleSaved}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Excluir complemento"
        content={
          deleteTarget
            ? `Tem certeza de que deseja excluir o grupo "${deleteTarget.name}"? Ele será removido dos produtos vinculados.`
            : ''
        }
        action={
          <Button
            variant="contained"
            color="error"
            disabled={deleting}
            onClick={handleConfirmDelete}
          >
            Excluir
          </Button>
        }
      />
    </>
  );
}
