import type { ProductCategory } from 'src/api/firestore/product-categories';

import { useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import {
  createProductCategory,
  updateProductCategory,
  deleteProductCategory,
} from 'src/api/firestore/product-categories';

import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { ConfirmDialog } from 'src/components/custom-dialog';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  enterpriseId: string;
  categories: ProductCategory[];
  onCreated: (cat: ProductCategory) => void;
  onUpdated: (cat: ProductCategory) => void;
  onDeleted: (catId: string) => void;
};

export function ProductCategoryManagerDialog({
  open,
  onClose,
  enterpriseId,
  categories,
  onCreated,
  onUpdated,
  onDeleted,
}: Props) {
  const [newName, setNewName] = useState('');
  const [newError, setNewError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingError, setEditingError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deletingCategory, setDeletingCategory] = useState<ProductCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) {
      setNewName('');
      setNewError(null);
      setEditingId(null);
      setEditingName('');
      setEditingError(null);
      setDeletingCategory(null);
    }
  }, [open]);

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
      const created = await createProductCategory(enterpriseId, { name: trimmed });
      toast.success('Categoria criada com sucesso!');
      setNewName('');
      onCreated(created);
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao criar categoria.'));
    } finally {
      setCreating(false);
    }
  };

  const handleStartEdit = (cat: ProductCategory) => {
    setEditingId(cat.id);
    setEditingName(cat.name);
    setEditingError(null);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditingName('');
    setEditingError(null);
  };

  const handleSaveEdit = async (cat: ProductCategory) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      setEditingError('Informe o nome da categoria.');
      return;
    }

    const duplicate = categories.some(
      (item) => item.id !== cat.id && item.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      setEditingError('Já existe outra categoria com este nome.');
      return;
    }

    if (trimmed === cat.name.trim()) {
      handleCancelEdit();
      return;
    }

    setEditingError(null);
    setSavingEdit(true);
    try {
      await updateProductCategory(enterpriseId, cat.id, { name: trimmed });
      const updated: ProductCategory = {
        ...cat,
        name: trimmed,
        updatedAt: new Date().toISOString(),
      };
      toast.success('Categoria atualizada!');
      onUpdated(updated);
      handleCancelEdit();
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao atualizar categoria.'));
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCategory) return;

    setDeleting(true);
    try {
      await deleteProductCategory(enterpriseId, deletingCategory.id);
      toast.success('Categoria excluída!');
      onDeleted(deletingCategory.id);
      if (editingId === deletingCategory.id) {
        handleCancelEdit();
      }
      setDeletingCategory(null);
    } catch (error) {
      console.error(error);
      toast.error(getFirebaseErrorMessage(error, 'Erro ao excluir categoria.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Dialog fullWidth maxWidth="sm" open={open} onClose={onClose}>
        <DialogTitle>Gerenciar categorias</DialogTitle>

        <DialogContent dividers>
          <Stack spacing={3} sx={{ pt: 0.5 }}>
            <Box component="form" onSubmit={handleCreate}>
              <Stack spacing={1.5}>
                <Typography variant="subtitle2">Nova categoria</Typography>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="flex-start">
                  <TextField
                    fullWidth
                    size="small"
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
                  />

                  <LoadingButton
                    type="submit"
                    variant="contained"
                    loading={creating}
                    sx={{ flexShrink: 0, height: 40 }}
                  >
                    Criar categoria
                  </LoadingButton>
                </Stack>
              </Stack>
            </Box>

            <Divider sx={{ borderStyle: 'dashed' }} />

            <Stack spacing={1.5}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="subtitle2">Categorias personalizadas</Typography>
                <Typography variant="caption" color="text.secondary">
                  {categories.length}{' '}
                  {categories.length === 1 ? 'cadastrada' : 'cadastradas'}
                </Typography>
              </Stack>

              {categories.length === 0 ? (
                <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>
                  Nenhuma categoria personalizada cadastrada ainda. Crie uma acima para usar nos seus
                  produtos.
                </Typography>
              ) : (
                <Stack spacing={1}>
                  {categories.map((cat) => {
                    const isEditing = editingId === cat.id;

                    return (
                      <Stack
                        key={cat.id}
                        direction="row"
                        alignItems="center"
                        spacing={1}
                        sx={{
                          px: 1.5,
                          py: 1,
                          borderRadius: 1,
                          bgcolor: 'background.neutral',
                        }}
                      >
                        {isEditing ? (
                          <>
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
                                  handleSaveEdit(cat);
                                } else if (e.key === 'Escape') {
                                  handleCancelEdit();
                                }
                              }}
                              error={Boolean(editingError)}
                              helperText={editingError}
                              disabled={savingEdit}
                            />

                            <IconButton
                              size="small"
                              color="primary"
                              onClick={() => handleSaveEdit(cat)}
                              disabled={savingEdit}
                              aria-label="Salvar categoria"
                            >
                              <Iconify icon="eva:checkmark-fill" width={18} />
                            </IconButton>

                            <IconButton
                              size="small"
                              color="inherit"
                              onClick={handleCancelEdit}
                              disabled={savingEdit}
                              aria-label="Cancelar edição"
                            >
                              <Iconify icon="eva:close-fill" width={18} />
                            </IconButton>
                          </>
                        ) : (
                          <>
                            <Typography variant="body2" sx={{ flexGrow: 1, fontWeight: 500 }}>
                              {cat.name}
                            </Typography>

                            <IconButton
                              size="small"
                              onClick={() => handleStartEdit(cat)}
                              aria-label={`Editar ${cat.name}`}
                            >
                              <Iconify icon="solar:pen-bold" width={18} />
                            </IconButton>

                            <IconButton
                              size="small"
                              color="error"
                              onClick={() => setDeletingCategory(cat)}
                              aria-label={`Excluir ${cat.name}`}
                            >
                              <Iconify icon="solar:trash-bin-trash-bold" width={18} />
                            </IconButton>
                          </>
                        )}
                      </Stack>
                    );
                  })}
                </Stack>
              )}
            </Stack>
          </Stack>
        </DialogContent>

        <DialogActions>
          <Button color="inherit" variant="outlined" onClick={onClose}>
            Fechar
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingCategory)}
        onClose={() => !deleting && setDeletingCategory(null)}
        title="Excluir categoria"
        content={`Tem certeza que deseja excluir a categoria "${deletingCategory?.name ?? ''}"? Produtos já cadastrados manterão o texto atual da categoria.`}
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
