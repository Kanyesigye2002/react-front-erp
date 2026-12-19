import type { DragEndEvent } from '@dnd-kit/core';
import type { Product } from 'src/api/firestore/products';
import type {
  ComplementGroup,
  ComplementOption,
  ComplementPricingMode,
} from 'src/api/firestore/product-complements';

import { CSS } from '@dnd-kit/utilities';
import { useMemo, useState, useEffect, useCallback } from 'react';
import {
  useSensor,
  DndContext,
  useSensors,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
} from '@dnd-kit/core';
import {
  arrayMove,
  useSortable,
  SortableContext,
  verticalListSortingStrategy,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Drawer from '@mui/material/Drawer';
import Select from '@mui/material/Select';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import Collapse from '@mui/material/Collapse';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import InputLabel from '@mui/material/InputLabel';
import LoadingButton from '@mui/lab/LoadingButton';
import FormControl from '@mui/material/FormControl';
import InputAdornment from '@mui/material/InputAdornment';
import CircularProgress from '@mui/material/CircularProgress';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { uploadProductImage } from 'src/api/firestore/storage';
import {
  createComplementGroup,
  updateComplementGroup,
} from 'src/api/firestore/product-complements';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

import {
  formatComplementRuleSummary,
  normalizeComplementGroupRules,
} from './complement-rules';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  enterpriseId: string;
  group: ComplementGroup | null;
  products: Product[];
  onSaved: (saved: ComplementGroup) => void;
};

function createOptionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `opt-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyOption(): ComplementOption {
  return {
    id: createOptionId(),
    name: '',
    description: '',
    imageUrl: '',
    price: 0,
    active: true,
  };
}

// ----------------------------------------------------------------------

type SortableOptionRowProps = {
  option: ComplementOption;
  pricingMode: ComplementPricingMode;
  uniformPrice: number;
  uploading: boolean;
  onChange: (optionId: string, patch: Partial<ComplementOption>) => void;
  onRemove: (optionId: string) => void;
  onUploadImage: (optionId: string, file: File) => void;
};

function SortableOptionRow({
  option,
  pricingMode,
  uniformPrice,
  uploading,
  onChange,
  onRemove,
  onUploadImage,
}: SortableOptionRowProps) {
  const [detailsOpen, setDetailsOpen] = useState(
    Boolean(option.description?.trim() || option.imageUrl?.trim())
  );

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: option.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const displayPrice = pricingMode === 'same_price' ? uniformPrice : option.price;

  return (
    <Box
      ref={setNodeRef}
      style={style}
      sx={{
        p: 1.5,
        borderRadius: 1.5,
        bgcolor: isDragging ? 'action.hover' : 'background.paper',
        border: (theme) =>
          `1px solid ${
            isDragging ? theme.vars.palette.primary.main : theme.vars.palette.divider
          }`,
        boxShadow: isDragging ? 4 : 0,
      }}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" spacing={1} alignItems="center">
          <IconButton
            size="small"
            aria-label="Mover opção"
            {...attributes}
            {...listeners}
            sx={{ cursor: 'grab', touchAction: 'none', color: 'text.secondary', flexShrink: 0 }}
          >
            <Iconify icon="mdi:drag" width={20} />
          </IconButton>

          <TextField
            size="small"
            fullWidth
            placeholder="Nome da opção"
            value={option.name}
            onChange={(e) => onChange(option.id, { name: e.target.value })}
          />

          <IconButton
            size="small"
            color="error"
            aria-label="Remover opção"
            onClick={() => onRemove(option.id)}
            sx={{ flexShrink: 0 }}
          >
            <Iconify icon="solar:trash-bin-trash-bold" width={18} />
          </IconButton>
        </Stack>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <TextField
            size="small"
            type="number"
            label="Preço (R$)"
            value={Number.isFinite(displayPrice) ? displayPrice : 0}
            disabled={pricingMode === 'same_price'}
            onChange={(e) => {
              const parsed = Number(e.target.value);
              onChange(option.id, {
                price: Number.isFinite(parsed) ? Math.max(0, parsed) : 0,
              });
            }}
            inputProps={{ min: 0, step: '0.01' }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Typography variant="caption" color="text.secondary">
                    R$
                  </Typography>
                </InputAdornment>
              ),
            }}
            sx={{ width: { xs: '100%', sm: 150 } }}
          />

          <Select
            size="small"
            value={option.active ? 'active' : 'paused'}
            onChange={(e) => onChange(option.id, { active: e.target.value === 'active' })}
            sx={{ minWidth: 132 }}
            renderValue={(val) => (
              <Label variant="soft" color={val === 'active' ? 'success' : 'warning'}>
                {val === 'active' ? 'Ativo' : 'Pausado'}
              </Label>
            )}
          >
            <MenuItem value="active">
              <Label variant="soft" color="success">
                Ativo
              </Label>
            </MenuItem>
            <MenuItem value="paused">
              <Label variant="soft" color="warning">
                Pausado
              </Label>
            </MenuItem>
          </Select>

          <Button
            size="small"
            color="inherit"
            onClick={() => setDetailsOpen((prev) => !prev)}
            endIcon={
              <Iconify
                icon={detailsOpen ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'}
                width={16}
              />
            }
            sx={{ ml: { sm: 'auto' }, alignSelf: { xs: 'flex-start', sm: 'center' } }}
          >
            Mais detalhes
          </Button>
        </Stack>

        <Collapse in={detailsOpen}>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <Divider sx={{ borderStyle: 'dashed' }} />

            <TextField
              size="small"
              fullWidth
              label="Descrição curta"
              placeholder="Ex.: Porção de 30g, sem lactose..."
              value={option.description || ''}
              onChange={(e) => onChange(option.id, { description: e.target.value })}
            />

            <Stack direction="row" spacing={1.5} alignItems="center">
              {option.imageUrl ? (
                <Avatar
                  src={option.imageUrl}
                  alt={option.name || 'Imagem da opção'}
                  variant="rounded"
                  sx={{ width: 44, height: 44, flexShrink: 0 }}
                />
              ) : (
                <Avatar
                  variant="rounded"
                  sx={{ width: 44, height: 44, bgcolor: 'background.neutral', flexShrink: 0 }}
                >
                  <Iconify icon="solar:gallery-add-bold" width={20} color="text.disabled" />
                </Avatar>
              )}

              <TextField
                size="small"
                fullWidth
                label="URL da imagem (opcional)"
                placeholder="https://..."
                value={option.imageUrl || ''}
                onChange={(e) => onChange(option.id, { imageUrl: e.target.value })}
              />

              <Button
                component="label"
                size="small"
                variant="outlined"
                color="inherit"
                disabled={uploading}
                startIcon={
                  uploading ? (
                    <CircularProgress size={14} color="inherit" />
                  ) : (
                    <Iconify icon="solar:upload-bold" width={16} />
                  )
                }
                sx={{ flexShrink: 0, whiteSpace: 'nowrap' }}
              >
                Enviar
                <input
                  hidden
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onUploadImage(option.id, file);
                    }
                    e.target.value = '';
                  }}
                />
              </Button>

              {option.imageUrl && (
                <IconButton
                  size="small"
                  color="error"
                  aria-label="Remover imagem"
                  onClick={() => onChange(option.id, { imageUrl: '' })}
                >
                  <Iconify icon="mingcute:close-line" width={16} />
                </IconButton>
              )}
            </Stack>
          </Stack>
        </Collapse>
      </Stack>
    </Box>
  );
}

// ----------------------------------------------------------------------

export function ComplementFormDrawer({
  open,
  onClose,
  enterpriseId,
  group,
  products,
  onSaved,
}: Props) {
  const [name, setName] = useState('');
  const [active, setActive] = useState(true);
  const [pricingMode, setPricingMode] = useState<ComplementPricingMode>('per_option');
  const [uniformPrice, setUniformPrice] = useState(0);
  const [options, setOptions] = useState<ComplementOption[]>([]);
  const [required, setRequired] = useState(false);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [minSelections, setMinSelections] = useState(0);
  const [maxSelections, setMaxSelections] = useState(1);
  const [allowRepeat, setAllowRepeat] = useState(false);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [uploadingOptionId, setUploadingOptionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');

  useEffect(() => {
    if (!open) return;

    if (group) {
      setName(group.name);
      setActive(group.active);
      setPricingMode(group.pricingMode);
      setUniformPrice(group.uniformPrice);
      setOptions(
        group.options.length > 0
          ? group.options.map((opt) => ({
              ...opt,
              description: opt.description ?? '',
              imageUrl: opt.imageUrl ?? '',
            }))
          : [createEmptyOption()]
      );
      setRequired(group.required);
      setAllowMultiple(group.allowMultiple);
      setMinSelections(group.minSelections);
      setMaxSelections(group.maxSelections);
      setAllowRepeat(group.allowRepeat);
      setProductIds([...group.productIds]);
    } else {
      setName('');
      setActive(true);
      setPricingMode('per_option');
      setUniformPrice(0);
      setOptions([createEmptyOption()]);
      setRequired(false);
      setAllowMultiple(false);
      setMinSelections(0);
      setMaxSelections(1);
      setAllowRepeat(false);
      setProductIds([]);
    }

    setProductSearch('');
    setNameError('');
  }, [open, group]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const normalizedRules = useMemo(
    () =>
      normalizeComplementGroupRules({
        required,
        allowMultiple,
        minSelections,
        maxSelections,
        allowRepeat,
      }),
    [required, allowMultiple, minSelections, maxSelections, allowRepeat]
  );

  const ruleSummaryText = useMemo(
    () => formatComplementRuleSummary(normalizedRules),
    [normalizedRules]
  );

  const linkedProducts = useMemo(
    () => products.filter((p) => productIds.includes(p.id)),
    [products, productIds]
  );

  const matchingUnlinkedProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return [];

    return products
      .filter(
        (p) =>
          !productIds.includes(p.id) &&
          (p.name.toLowerCase().includes(term) ||
            (p.category && p.category.toLowerCase().includes(term)) ||
            (p.sku && p.sku.toLowerCase().includes(term)))
      )
      .slice(0, 8);
  }, [products, productIds, productSearch]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active: dragged, over } = event;
    if (!over || dragged.id === over.id) return;

    setOptions((prev) => {
      const oldIndex = prev.findIndex((item) => item.id === dragged.id);
      const newIndex = prev.findIndex((item) => item.id === over.id);
      if (oldIndex < 0 || newIndex < 0) return prev;
      return arrayMove(prev, oldIndex, newIndex);
    });
  }, []);

  const handleOptionChange = useCallback(
    (optionId: string, patch: Partial<ComplementOption>) => {
      setOptions((prev) =>
        prev.map((opt) => (opt.id === optionId ? { ...opt, ...patch } : opt))
      );
    },
    []
  );

  const handleRemoveOption = useCallback((optionId: string) => {
    setOptions((prev) => prev.filter((opt) => opt.id !== optionId));
  }, []);

  const handleAddOption = () => {
    setOptions((prev) => [...prev, createEmptyOption()]);
  };

  const handleUploadOptionImage = useCallback(
    async (optionId: string, file: File) => {
      setUploadingOptionId(optionId);
      try {
        const url = await uploadProductImage(
          enterpriseId,
          `complement-${optionId}-${Date.now()}`,
          file
        );
        handleOptionChange(optionId, { imageUrl: url });
        toast.success('Imagem enviada com sucesso!');
      } catch (error) {
        console.error(error);
        toast.error(getFirebaseErrorMessage(error, 'Erro ao enviar imagem da opção'));
      } finally {
        setUploadingOptionId(null);
      }
    },
    [enterpriseId, handleOptionChange]
  );

  const handleToggleRequired = (checked: boolean) => {
    setRequired(checked);
    if (checked) {
      setMinSelections((prev) => Math.max(1, prev));
    } else if (!allowMultiple) {
      setMinSelections(0);
    }
  };

  const handleToggleAllowMultiple = (checked: boolean) => {
    setAllowMultiple(checked);
    if (checked) {
      setMaxSelections((prev) => Math.max(2, prev));
      if (required) {
        setMinSelections((prev) => Math.max(1, prev));
      }
    } else {
      setMaxSelections(1);
      setAllowRepeat(false);
      setMinSelections(required ? 1 : 0);
    }
  };

  const handleLinkProduct = (productId: string) => {
    setProductIds((prev) => (prev.includes(productId) ? prev : [...prev, productId]));
    setProductSearch('');
  };

  const handleUnlinkProduct = (productId: string) => {
    setProductIds((prev) => prev.filter((id) => id !== productId));
  };

  const handleSave = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Informe o nome do complemento.');
      toast.error('Informe o nome do complemento.');
      return;
    }

    const sanitizedOptions = options
      .map((opt) => ({
        ...opt,
        name: opt.name.trim(),
        description: opt.description?.trim() || undefined,
        imageUrl: opt.imageUrl?.trim() || undefined,
        price: pricingMode === 'same_price' ? Math.max(0, uniformPrice) : Math.max(0, opt.price),
      }))
      .filter((opt) => opt.name.length > 0);

    if (sanitizedOptions.length === 0) {
      toast.error('Adicione pelo menos uma opção com nome.');
      return;
    }

    const rules = normalizeComplementGroupRules({
      required,
      allowMultiple,
      minSelections,
      maxSelections,
      allowRepeat,
    });

    const payload = {
      name: trimmedName,
      active,
      pricingMode,
      uniformPrice: Math.max(0, Number(uniformPrice) || 0),
      ...rules,
      options: sanitizedOptions,
      productIds,
      sortOrder: group?.sortOrder ?? 0,
    };

    setSaving(true);
    try {
      let saved: ComplementGroup;
      if (group) {
        await updateComplementGroup(enterpriseId, group.id, payload);
        saved = {
          ...group,
          ...payload,
          updatedAt: new Date().toISOString(),
        };
        toast.success('Complemento atualizado com sucesso!');
      } else {
        saved = await createComplementGroup(enterpriseId, payload);
        toast.success('Complemento criado com sucesso!');
      }

      onSaved(saved);
      onClose();
    } catch (error) {
      console.error(error);
      toast.error(
        getFirebaseErrorMessage(
          error,
          group ? 'Erro ao atualizar complemento' : 'Erro ao criar complemento'
        )
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={saving ? undefined : onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 540 },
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
        sx={{ px: 2.5, py: 2 }}
      >
        <Box>
          <Typography variant="overline" color="text.secondary" sx={{ display: 'block' }}>
            Complemento
          </Typography>
          <Typography variant="h6">
            {group ? 'Editar complemento' : 'Novo complemento'}
          </Typography>
        </Box>

        <IconButton onClick={onClose} disabled={saving} aria-label="Fechar">
          <Iconify icon="mingcute:close-line" />
        </IconButton>
      </Stack>

      <Divider />

      {/* Scrollable Body */}
      <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
        <Stack spacing={3}>
          {/* Nome + Status */}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              required
              fullWidth
              label="Nome"
              placeholder="Ex.: Escolha os acompanhamentos"
              value={name}
              error={Boolean(nameError)}
              helperText={nameError || undefined}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError('');
              }}
            />

            <FormControl sx={{ minWidth: { xs: '100%', sm: 180 }, flexShrink: 0 }}>
              <InputLabel id="complement-delivery-status-label">Status no delivery</InputLabel>
              <Select
                labelId="complement-delivery-status-label"
                label="Status no delivery"
                value={active ? 'active' : 'paused'}
                onChange={(e) => setActive(e.target.value === 'active')}
                renderValue={(val) => (
                  <Label variant="soft" color={val === 'active' ? 'success' : 'warning'}>
                    {val === 'active' ? 'Ativo' : 'Pausado'}
                  </Label>
                )}
              >
                <MenuItem value="active">
                  <Label variant="soft" color="success">
                    Ativo
                  </Label>
                </MenuItem>
                <MenuItem value="paused">
                  <Label variant="soft" color="warning">
                    Pausado
                  </Label>
                </MenuItem>
              </Select>
            </FormControl>
          </Stack>

          <Divider />

          {/* Opções */}
          <Stack spacing={2}>
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              spacing={1.5}
            >
              <Typography variant="subtitle1">Opções</Typography>

              <Select
                size="small"
                value={pricingMode}
                onChange={(e) => setPricingMode(e.target.value as ComplementPricingMode)}
                sx={{ minWidth: 170 }}
              >
                <MenuItem value="per_option">Preço por opção</MenuItem>
                <MenuItem value="same_price">Mesmo preço</MenuItem>
              </Select>
            </Stack>

            {pricingMode === 'same_price' && (
              <TextField
                size="small"
                type="number"
                label="Preço de cada opção"
                value={uniformPrice}
                onChange={(e) => {
                  const parsed = Number(e.target.value);
                  setUniformPrice(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                }}
                inputProps={{ min: 0, step: '0.01' }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Typography variant="caption" color="text.secondary">
                        R$
                      </Typography>
                    </InputAdornment>
                  ),
                }}
                helperText="Este valor será aplicado automaticamente a todas as opções deste grupo."
              />
            )}

            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={options.map((opt) => opt.id)}
                strategy={verticalListSortingStrategy}
              >
                <Stack spacing={1.25}>
                  {options.map((option) => (
                    <SortableOptionRow
                      key={option.id}
                      option={option}
                      pricingMode={pricingMode}
                      uniformPrice={uniformPrice}
                      uploading={uploadingOptionId === option.id}
                      onChange={handleOptionChange}
                      onRemove={handleRemoveOption}
                      onUploadImage={handleUploadOptionImage}
                    />
                  ))}
                </Stack>
              </SortableContext>
            </DndContext>

            <Typography variant="caption" color="text.secondary">
              Para mover, aperte espaço e use as setas. Espaço de novo para soltar, Esc para
              cancelar.
            </Typography>

            <Button
              variant="outlined"
              color="inherit"
              startIcon={<Iconify icon="mingcute:add-line" />}
              onClick={handleAddOption}
              sx={{ alignSelf: 'flex-start' }}
            >
              Nova opção
            </Button>
          </Stack>

          <Divider />

          {/* Regras */}
          <Stack spacing={2}>
            <Typography variant="subtitle1">Regras</Typography>

            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Box>
                <Typography variant="subtitle2">Obrigatório</Typography>
                <Typography variant="caption" color="text.secondary">
                  O cliente precisa escolher para seguir com o pedido
                </Typography>
              </Box>
              <Switch
                checked={required}
                onChange={(e) => handleToggleRequired(e.target.checked)}
              />
            </Stack>

            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Box>
                <Typography variant="subtitle2">Mais de uma opção</Typography>
                <Typography variant="caption" color="text.secondary">
                  O cliente pode escolher várias opções diferentes
                </Typography>
              </Box>
              <Switch
                checked={allowMultiple}
                onChange={(e) => handleToggleAllowMultiple(e.target.checked)}
              />
            </Stack>

            <Collapse in={allowMultiple}>
              <Stack direction="row" spacing={2} sx={{ pt: 0.5 }}>
                <TextField
                  size="small"
                  fullWidth
                  type="number"
                  label="Mínimo"
                  value={minSelections}
                  onChange={(e) => {
                    const parsed = Math.floor(Number(e.target.value) || 0);
                    const nextMin = required ? Math.max(1, parsed) : Math.max(0, parsed);
                    setMinSelections(nextMin);
                    if (nextMin > maxSelections) {
                      setMaxSelections(nextMin);
                    }
                  }}
                  inputProps={{ min: required ? 1 : 0, step: 1 }}
                />

                <TextField
                  size="small"
                  fullWidth
                  type="number"
                  label="Máximo"
                  value={maxSelections}
                  onChange={(e) => {
                    const parsed = Math.max(1, Math.floor(Number(e.target.value) || 1));
                    setMaxSelections(parsed);
                    if (minSelections > parsed) {
                      setMinSelections(parsed);
                    }
                  }}
                  inputProps={{ min: 1, step: 1 }}
                />
              </Stack>
            </Collapse>

            <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={2}>
              <Box sx={{ opacity: allowMultiple ? 1 : 0.5 }}>
                <Typography variant="subtitle2">Repetir a mesma opção</Typography>
                <Typography variant="caption" color="text.secondary">
                  O cliente pode pedir a mesma opção mais de uma vez, como 2 porções de bacon
                </Typography>
              </Box>
              <Switch
                checked={allowMultiple && allowRepeat}
                disabled={!allowMultiple}
                onChange={(e) => setAllowRepeat(e.target.checked)}
              />
            </Stack>

            <Box
              sx={{
                px: 1.5,
                py: 1.25,
                borderRadius: 1.25,
                bgcolor: 'background.neutral',
              }}
            >
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                Resumo da regra
              </Typography>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                {ruleSummaryText}
              </Typography>
            </Box>
          </Stack>

          <Divider />

          {/* Produtos onde aparece */}
          <Stack spacing={1.5}>
            <Typography variant="subtitle1">Produtos onde aparece</Typography>

            <TextField
              size="small"
              fullWidth
              placeholder="Busque pelo nome do produto"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Iconify icon="eva:search-fill" sx={{ color: 'text.disabled' }} />
                  </InputAdornment>
                ),
              }}
            />

            {productSearch.trim() && (
              <Box
                sx={{
                  borderRadius: 1.25,
                  border: (theme) => `1px solid ${theme.vars.palette.divider}`,
                  overflow: 'hidden',
                }}
              >
                {matchingUnlinkedProducts.length === 0 ? (
                  <Typography variant="caption" color="text.secondary" sx={{ p: 1.5, display: 'block' }}>
                    Nenhum produto disponível encontrado para essa busca.
                  </Typography>
                ) : (
                  <Stack divider={<Divider />}>
                    {matchingUnlinkedProducts.map((product) => (
                      <Stack
                        key={product.id}
                        direction="row"
                        alignItems="center"
                        justifyContent="space-between"
                        onClick={() => handleLinkProduct(product.id)}
                        sx={{
                          px: 1.5,
                          py: 1,
                          cursor: 'pointer',
                          '&:hover': { bgcolor: 'action.hover' },
                        }}
                      >
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                            {product.name}
                          </Typography>
                          {product.category && (
                            <Typography variant="caption" color="text.secondary" noWrap>
                              {product.category}
                            </Typography>
                          )}
                        </Box>

                        <Iconify icon="mingcute:add-line" width={18} color="primary.main" />
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Box>
            )}

            {linkedProducts.length === 0 ? (
              <Typography variant="caption" color="text.secondary">
                Nenhum produto vinculado ainda.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {linkedProducts.map((product) => (
                  <Stack
                    key={product.id}
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    spacing={1.5}
                    sx={{
                      px: 1.5,
                      py: 1,
                      borderRadius: 1.25,
                      bgcolor: 'background.neutral',
                    }}
                  >
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
                        {product.name}
                      </Typography>
                      {product.category && (
                        <Typography variant="caption" color="text.secondary" noWrap>
                          {product.category}
                        </Typography>
                      )}
                    </Box>

                    <Button
                      size="small"
                      color="error"
                      variant="text"
                      onClick={() => handleUnlinkProduct(product.id)}
                      sx={{ flexShrink: 0 }}
                    >
                      Remover
                    </Button>
                  </Stack>
                ))}
              </Stack>
            )}
          </Stack>
        </Stack>
      </Box>

      {/* Sticky Footer */}
      <Divider />
      <Stack
        direction="row"
        spacing={1.5}
        justifyContent="flex-end"
        sx={{ px: 2.5, py: 2, bgcolor: 'background.paper' }}
      >
        <Button variant="outlined" color="inherit" onClick={onClose} disabled={saving}>
          Cancelar
        </Button>

        <LoadingButton variant="contained" color="primary" loading={saving} onClick={handleSave}>
          Salvar complemento
        </LoadingButton>
      </Stack>
    </Drawer>
  );
}
