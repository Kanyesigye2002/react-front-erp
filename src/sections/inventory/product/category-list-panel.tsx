import type { Product } from 'src/api/firestore/products';
import type {
  ProductCategory,
  ProductCategoryDeliveryStatus,
} from 'src/api/firestore/product-categories';

import { useRef, useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import Skeleton from '@mui/material/Skeleton';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import InputAdornment from '@mui/material/InputAdornment';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import {
  updateProductCategory,
  deleteProductCategory,
  ensureExistingProductCategories,
} from 'src/api/firestore/product-categories';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { EmptyContent } from 'src/components/empty-content';
import { ConfirmDialog } from 'src/components/custom-dialog';

import { CategoryFormDrawer } from './category-form-drawer';

// ----------------------------------------------------------------------

const DEFAULT_PRODUCT_CATEGORIES = [
  'Açaí Processado',
  'Potes & Copos Prontos',
  'Polpas & Frutas',
  'Complementos & Granolas',
  'Insumos',
  'Embalagens & Descartáveis',
  'Outros',
];

const DELIVERY_STATUS_META: Record<
  ProductCategoryDeliveryStatus,
  { label: string; color: 'success' | 'warning' | 'error' }
> = {
  active: { label: 'Ativo', color: 'success' },
  out_of_stock: { label: 'Em falta', color: 'warning' },
  inactive: { label: 'Inativo', color: 'error' },
};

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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<ProductCategory | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProductCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const lastTriggerRef = useRef(createTrigger);
  const syncedEnterpriseRef = useRef<string | null>(null);
  const productsRef = useRef(products);
  productsRef.current = products;

  useEffect(() => {
    if (!enterpriseId) {
      syncedEnterpriseRef.current = null;
      setCategories([]);
      setLoading(false);
      return;
    }

    if (syncedEnterpriseRef.current === enterpriseId) {
      return;
    }

    syncedEnterpriseRef.current = enterpriseId;
    let active = true;

    const loadAndSync = async () => {
      setLoading(true);
      try {
        const productCategoryNames = productsRef.current
          .map((product) => product.category)
          .filter((value): value is string => Boolean(value && value.trim()));
        const candidateNames = [...productCategoryNames, ...DEFAULT_PRODUCT_CATEGORIES];
        const synced = await ensureExistingProductCategories(enterpriseId, candidateNames);
        if (active) {
          setCategories(synced);
        }
      } catch (error) {
        console.error(error);
        if (active) {
          toast.error(getFirebaseErrorMessage(error, 'Erro ao carregar categorias'));
          setCategories([]);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    loadAndSync();

    // eslint-disable-next-line consistent-return
    return () => {
      active = false;
    };
  }, [enterpriseId]);

  const handleOpenCreate = useCallback(() => {
    setEditingCategory(null);
    setDrawerOpen(true);
  }, []);

  const handleOpenEdit = useCallback((category: ProductCategory) => {
    setEditingCategory(category);
    setDrawerOpen(true);
  }, []);

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false);
    setEditingCategory(null);
  }, []);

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

  const existingNames = useMemo(() => categories.map((cat) => cat.name), [categories]);

  const handleDrawerSaved = useCallback((saved: ProductCategory) => {
    setCategories((prev) => {
      const exists = prev.some((cat) => cat.id === saved.id);
      const next = exists
        ? prev.map((cat) => (cat.id === saved.id ? saved : cat))
        : [...prev, saved];
      return [...next].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'pt-BR')
      );
    });
  }, []);

  const handleToggleActive = async (category: ProductCategory, nextActive: boolean) => {
    const nextStatus: ProductCategoryDeliveryStatus = nextActive ? 'active' : 'inactive';

    setCategories((prev) =>
      prev.map((cat) =>
        cat.id === category.id ? { ...cat, active: nextActive, deliveryStatus: nextStatus } : cat
      )
    );

    try {
      await updateProductCategory(enterpriseId, category.id, {
        deliveryStatus: nextStatus,
        active: nextActive,
      });
      toast.success(nextActive ? 'Categoria ativada.' : 'Categoria inativada.');
    } catch (error) {
      console.error(error);
      setCategories((prev) =>
        prev.map((cat) =>
          cat.id === category.id
            ? { ...cat, active: category.active, deliveryStatus: category.deliveryStatus }
            : cat
        )
      );
      toast.error(getFirebaseErrorMessage(error, 'Erro ao alterar status da categoria'));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProductCategory(enterpriseId, deleteTarget.id);
      setCategories((prev) => prev.filter((cat) => cat.id !== deleteTarget.id));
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
                const linkedCount =
                  productCountByCategory.get(category.name.trim().toLowerCase()) ?? 0;
                const statusMeta =
                  DELIVERY_STATUS_META[category.deliveryStatus] ?? DELIVERY_STATUS_META.active;
                const isActive = category.deliveryStatus === 'active';

                return (
                  <Stack
                    key={category.id}
                    direction={{ xs: 'column', sm: 'row' }}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={2}
                    onClick={() => handleOpenEdit(category)}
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
                        isActive
                          ? 'Categoria ativa (clique para inativar)'
                          : 'Categoria inativa (clique para ativar)'
                      }
                    >
                      <Box onClick={(e) => e.stopPropagation()}>
                        <Switch
                          checked={isActive}
                          onChange={(e) => handleToggleActive(category, e.target.checked)}
                        />
                      </Box>
                    </Tooltip>

                    <Stack
                      spacing={0.75}
                      sx={{ minWidth: 0, flex: 1, width: { xs: '100%', sm: 'auto' } }}
                    >
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
                          {category.name}
                        </Typography>

                        <Label variant="soft" color={statusMeta.color}>
                          {statusMeta.label}
                        </Label>
                      </Stack>

                      {(category.model === 'pizza' ||
                        category.requireAdvanceScheduling ||
                        !category.allowPromotion ||
                        category.restrictHours) && (
                        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                          {category.model === 'pizza' && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label="Pizza"
                              sx={{ height: 22, fontSize: 11 }}
                            />
                          )}
                          {category.requireAdvanceScheduling && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label="Agendamento prévio"
                              sx={{ height: 22, fontSize: 11 }}
                            />
                          )}
                          {!category.allowPromotion && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label="Sem divulgação"
                              sx={{ height: 22, fontSize: 11 }}
                            />
                          )}
                          {category.restrictHours && (
                            <Chip
                              size="small"
                              variant="outlined"
                              label={
                                category.availableFrom && category.availableTo
                                  ? `Horário ${category.availableFrom}–${category.availableTo}`
                                  : 'Horário restrito'
                              }
                              sx={{ height: 22, fontSize: 11 }}
                            />
                          )}
                        </Stack>
                      )}
                    </Stack>

                    <Stack
                      direction="row"
                      alignItems="center"
                      spacing={1}
                      sx={{ flexShrink: 0, alignSelf: { xs: 'flex-end', sm: 'center' } }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Label variant="soft" color={linkedCount > 0 ? 'info' : 'default'}>
                        {linkedCount} {linkedCount === 1 ? 'produto' : 'produtos'}
                      </Label>

                      <Tooltip title="Editar">
                        <IconButton
                          size="small"
                          onClick={() => handleOpenEdit(category)}
                          aria-label={`Editar ${category.name}`}
                        >
                          <Iconify icon="solar:pen-bold" width={18} />
                        </IconButton>
                      </Tooltip>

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

      <CategoryFormDrawer
        open={drawerOpen}
        onClose={handleCloseDrawer}
        enterpriseId={enterpriseId}
        category={editingCategory}
        existingNames={existingNames}
        onSaved={handleDrawerSaved}
      />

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
