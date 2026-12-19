import type { Product } from 'src/api/firestore/products';
import type { ProductCategory } from 'src/api/firestore/product-categories';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import Skeleton from '@mui/material/Skeleton';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import InputAdornment from '@mui/material/InputAdornment';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import {
  listProductCategories,
  createProductCategory,
  updateProductCategory,
  deleteProductCategory,
} from 'src/api/firestore/product-categories';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { EmptyContent } from 'src/components/empty-content';
import { ConfirmDialog } from 'src/components/custom-dialog';

// ----------------------------------------------------------------------

type Props = {
  enterpriseId: string;
  products: Product[];
  createTrigger?: number;
};

// ----------------------------------------------------------------------

export function CategoryListPanel({ enterpriseId, products, createTrigger = 0 }: Props) {
  const [loading, setLoading] = useState(true);
  const [categories, setCategories] = useState<ProductCategory[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingError, setEditingError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ProductCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const lastTriggerRef = useRef(createTrigger);

  const loadCategories = useCallback(async () => {
    if (!enterpriseId) {
      setCategories([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      setCategories(await listProductCategories(enterpriseId));
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao carregar categorias'));
      setCategories([]);
    } finally {
      setLoading(false);
    }
  }, [enterpriseId]);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  const handleOpenCreate = useCallback(() => {
    setNewName('');
    setNewError(null);
    setCreateDialogOpen(true);
  }, []);

  const handleCloseCreate = () => {
    if (creating) return;
    setCreateDialogOpen(false);
    setNewName('');
    setNewError(null);
  };

  useEffect(() => {
    if (createTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = createTrigger;
      handleOpenCreate();
    }
  }, [createTrigger, handleOpenCreate]);

  const productCountByCategory = useMemo(() => {
    const counts = new Map<string, number>();
    products.forEach((product) => {
      const key = product.category?.trim().toLowerCase();
      if (!key) return;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    });
    return counts;
  }, [products]);

  const handleCreate = async (event?: React.FormEvent) => {
    if (event) event.preventDefault();

    const trimmed = newName.trim();
    if (!trimmed) {
      setNewError('Informe o nome da categoria.');
      return;
    }

    const duplicate = categories.some(
      (cat) => cat.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setNewError('Já existe uma categoria com este nome.');
      return;
    }

    setNewError(null);
    setCreating(true);
    try {
      const created = await createProductCategory(enterpriseId, {
        name: trimmed,
        sortOrder: categories.length,
      });
      setCategories((prev) => [...prev, created]);
      toast.success('Categoria criada com sucesso!');
      setCreateDialogOpen(false);
      setNewName('');
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao criar categoria'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (category: ProductCategory, nextActive: boolean) => {
    setCategories((prev) =>
      prev.map((cat) => (cat.id === category.id ? { ...cat, active: nextActive } : cat))
    );

    try {
      await updateProductCategory(enterpriseId, category.id, { active: nextActive });
      toast.success(nextActive ? 'Categoria ativada.' : 'Categoria pausada.');
    } catch (error) {
      console.error(error);
      setCategories((prev) =>
        prev.map((cat) => (cat.id === category.id ? { ...cat, active: category.active } : cat))
      );
      toast.error(getFirebaseErrorMessage(error, 'Erro ao alterar status da categoria'));
    }
  };

  const handleStartEdit = (category: ProductCategory) => {
    setEditingId(category.id);
    setEditingName(category.name);
    setEditingError(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingName('');
    setEditingError(null);
  };

  const handleSaveEdit = async (category: ProductCategory) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingError('Informe o nome da categoria.');
      return;
    }

    const duplicate = categories.some(
      (cat) => cat.id !== category.id && cat.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setEditingError('Já existe outra categoria com este nome.');
      return;
    }

    if (trimmed === category.name.trim()) {
      handleCancelEdit();
      return;
    }

    setEditingError(null);
    setSavingEdit(true);
    try {
      await updateProductCategory(enterpriseId, category.id, { name: trimmed });
      setCategories((prev) =>
        prev.map((cat) =>
          cat.id === category.id
            ? { ...cat, name: trimmed, updatedAt: new Date().toISOString() }
            : cat
        )
      );
      toast.success('Categoria atualizada com sucesso!');
      handleCancelEdit();
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao atualizar categoria'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProductCategory(enterpriseId, deleteTarget.id);
      setCategories((prev) => prev.filter((cat) => cat.id !== deleteTarget.id));
      if (editingId === deleteTarget.id) {
        handleCancelEdit();
      }
      toast.success('Categoria excluída com sucesso!');
      setDeleteTarget(null);
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao excluir categoria'));
    } finally {
      setDeleting(false);
    }
  };

  const filteredCategories = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return categories;
    return categories.filter((cat) => cat.name.toLowerCase().includes(term));
  }, [categories, searchQuery]);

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
            placeholder="Buscar categoria..."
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
            Nova categoria
          </Button>
        </Stack>

        <Divider />

        {/* List / Loading / Empty */}
        {loading ? (
          <Stack divider={<Divider />} sx={{ p: 2.5 }} spacing={2}>
            {[...Array(4)].map((_, index) => (
              <Stack key={index} direction="row" alignItems="center" spacing={2} sx={{ py: 0.75 }}>
                <Skeleton animation="wave" variant="rounded" width={42} height={24} />
                <Skeleton animation="wave" variant="text" width="38%" height={22} sx={{ flex: 1 }} />
                <Skeleton animation="wave" variant="rounded" width={92} height={24} />
                <Skeleton animation="wave" variant="circular" width={32} height={32} />
                <Skeleton animation="wave" variant="circular" width={32} height={32} />
              </Stack>
            ))}
          </Stack>
        ) : filteredCategories.length === 0 ? (
          <Box sx={{ py: 8 }}>
            <EmptyContent
              title={
                searchQuery.trim()
                  ? 'Nenhuma categoria encontrada'
                  : 'Nenhuma categoria cadastrada'
              }
              description={
                searchQuery.trim()
                  ? 'Tente buscar por outro nome de categoria.'
                  : 'Crie categorias para organizar seu catálogo de produtos no PDV e no Cardápio Online.'
              }
              action={
                !searchQuery.trim() ? (
                  <Button
                    variant="contained"
                    startIcon={<Iconify icon="mingcute:add-line" />}
                    onClick={handleOpenCreate}
                    sx={{ mt: 2 }}
                  >
                    Nova categoria
                  </Button>
                ) : undefined
              }
            />
          </Box>
        ) : (
          <>
            <Stack divider={<Divider />}>
              {filteredCategories.map((category) => {
                const isEditing = editingId === category.id;
                const linkedCount =
                  productCountByCategory.get(category.name.trim().toLowerCase()) ?? 0;

                return (
                  <Stack
                    key={category.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={2}
                    sx={{
                      px: 2.5,
                      py: 2,
                      transition: (theme) => theme.transitions.create('background-color'),
                      '&:hover': { bgcolor: 'action.hover' },
                    }}
                  >
                    <Tooltip
                      title={
                        category.active
                          ? 'Categoria ativa (clique para pausar)'
                          : 'Categoria pausada (clique para ativar)'
                      }
                    >
                      <Switch
                        checked={category.active}
                        onChange={(e) => handleToggleActive(category, e.target.checked)}
                      />
                    </Tooltip>

                    <Stack spacing={0.25} sx={{ minWidth: 0, flex: 1, width: { xs: '100%', sm: 'auto' } }}>
                      {isEditing ? (
                        <Stack direction="row" spacing={1} alignItems="flex-start">
                          <TextField
                            fullWidth
                            size="small"
                            autoFocus
                            value={editingName}
                            onChange={(e) => {
                              setEditingName(e.target.value);
                              if (editingError) setEditingError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveEdit(category);
                              } else if (e.key === 'Escape') {
                                handleCancelEdit();
                              }
                            }}
                            error={Boolean(editingError)}
                            helperText={editingError}
                            disabled={savingEdit}
                          />

                          <Tooltip title="Salvar">
                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => handleSaveEdit(category)}
                              disabled={savingEdit}
                              aria-label="Salvar categoria"
                              sx={{ mt: 0.5 }}
                            >
                              <Iconify icon="eva:checkmark-fill" width={18} />
                            </IconButton>
                          </Tooltip>

                          <Tooltip title="Cancelar">
                            <IconButton
                              size="small"
                              color="inherit"
                              onClick={handleCancelEdit}
                              disabled={savingEdit}
                              aria-label="Cancelar edição"
                              sx={{ mt: 0.5 }}
                            >
                              <Iconify icon="eva:close-fill" width={18} />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      ) : (
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                          <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
                            {category.name}
                          </Typography>

                          {!category.active && (
                            <Label variant="soft" color="warning">
                              Pausada
                            </Label>
                          )}
                        </Stack>
                      )}
                    </Stack>

                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      sx={{ flexShrink: 0, alignSelf: { xs: 'flex-end', sm: 'center' } }}
                    >
                      <Label variant="soft" color={linkedCount > 0 ? 'info' : 'default'}>
                        {linkedCount} {linkedCount === 1 ? 'produto' : 'produtos'}
                      </Label>

                      {!isEditing && (
                        <Tooltip title="Renomear">
                          <IconButton
                            size="small"
                            onClick={() => handleStartEdit(category)}
                            aria-label={`Renomear ${category.name}`}
                          >
                            <Iconify icon="solar:pen-bold" width={18} />
                          </IconButton>
                        </Tooltip>
                      )}

                      <Tooltip title="Excluir">
                        <IconButton
                          size="small"
                          color="error"
                          onClick={() => setDeleteTarget(category)}
                          aria-label={`Excluir ${category.name}`}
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
                Nova categoria
              </Button>
            </Box>
          </>
        )}
      </Card>

      <Dialog fullWidth maxWidth="xs" open={createDialogOpen} onClose={handleCloseCreate}>
        <Box component="form" onSubmit={handleCreate}>
          <DialogTitle>Nova categoria</DialogTitle>

          <DialogContent sx={{ pt: 1 }}>
            <TextField
              autoFocus
              fullWidth
              label="Nome da categoria"
              placeholder="Ex.: Açaí no Copo, Bebidas, Combos"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (newError) setNewError(null);
              }}
              error={Boolean(newError)}
              helperText={newError || ' '}
              disabled={creating}
              sx={{ mt: 1 }}
            />
          </DialogContent>

          <DialogActions>
            <Button color="inherit" variant="outlined" onClick={handleCloseCreate} disabled={creating}>
              Cancelar
            </Button>
            <LoadingButton type="submit" variant="contained" loading={creating}>
              Salvar
            </LoadingButton>
          </DialogActions>
        </Box>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title="Excluir categoria"
        content={
          deleteTarget
            ? `Tem certeza de que deseja excluir a categoria "${deleteTarget.name}"? Produtos já cadastrados manterão o texto atual da categoria.`
            : ''
        }
        action={
          <LoadingButton
            variant="contained"
            color="error"
            loading={deleting}
            onClick={handleConfirmDelete}
          >
            Excluir
          </LoadingButton>
        }
      />
    </>
  );
}
