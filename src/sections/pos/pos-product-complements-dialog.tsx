import type { Product } from 'src/api/firestore/products';
import type {
  ComplementGroup,
  SelectedProductComplement,
} from 'src/sections/inventory/product/complement-rules';

import { useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import Divider from '@mui/material/Divider';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import DialogTitle from '@mui/material/DialogTitle';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';

import { fCurrency } from 'src/utils/format-number';
import { getEffectiveProductPrice } from 'src/utils/product-pricing';

import { Iconify } from 'src/components/iconify';
import { Scrollbar } from 'src/components/scrollbar';

import { ProductComplementsSelector } from 'src/sections/public-store/product-complements-selector';
import {
  validateGroupSelection,
  getEffectiveOptionPrice,
} from 'src/sections/inventory/product/complement-rules';

// ----------------------------------------------------------------------

export type PosComplementSelectionResult = {
  product: Product;
  qty: number;
  complements: SelectedProductComplement[];
  notes?: string;
};

type Props = {
  open: boolean;
  product: Product | null;
  groups: ComplementGroup[];
  onClose: () => void;
  onConfirm: (result: PosComplementSelectionResult) => void;
};

export function PosProductComplementsDialog({
  open,
  product,
  groups,
  onClose,
  onConfirm,
}: Props) {
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState('');
  const [selections, setSelections] = useState<Record<string, Record<string, number>>>({});

  useEffect(() => {
    if (open && product) {
      setQty(1);
      setNotes('');
      setSelections({});
    }
  }, [open, product]);

  const handleSelectSingle = useCallback((groupId: string, optionId: string) => {
    setSelections((prev) => ({
      ...prev,
      [groupId]: { [optionId]: 1 },
    }));
  }, []);

  const handleChangeSelection = useCallback(
    (groupId: string, optionId: string, nextQty: number) => {
      setSelections((prev) => {
        const currentGroup = { ...(prev[groupId] ?? {}) };
        if (nextQty <= 0) {
          delete currentGroup[optionId];
        } else {
          currentGroup[optionId] = nextQty;
        }
        return {
          ...prev,
          [groupId]: currentGroup,
        };
      });
    },
    []
  );

  const selectedComplements = useMemo<SelectedProductComplement[]>(() => {
    const list: SelectedProductComplement[] = [];
    groups.forEach((group) => {
      const groupSel = selections[group.id] ?? {};
      group.options.forEach((opt) => {
        const optQty = groupSel[opt.id] ?? 0;
        if (optQty > 0) {
          list.push({
            groupId: group.id,
            groupName: group.name,
            optionId: opt.id,
            optionName: opt.name,
            qty: optQty,
            unitPrice: getEffectiveOptionPrice(group, opt),
          });
        }
      });
    });
    return list;
  }, [groups, selections]);

  const validation = useMemo(() => {
    const missingGroups: string[] = [];
    groups.forEach((group) => {
      const check = validateGroupSelection(group, selections[group.id] ?? {});
      if (!check.valid) {
        missingGroups.push(group.name);
      }
    });
    return {
      valid: missingGroups.length === 0,
      missingGroups,
    };
  }, [groups, selections]);

  const baseUnitPrice = product ? getEffectiveProductPrice(product).effectivePrice : 0;
  const complementsUnitTotal = useMemo(
    () => selectedComplements.reduce((acc, item) => acc + item.unitPrice * item.qty, 0),
    [selectedComplements]
  );
  const totalPrice = Math.round((baseUnitPrice + complementsUnitTotal) * qty * 100) / 100;

  const handleConfirm = () => {
    if (!product || !validation.valid) return;
    onConfirm({
      product,
      qty,
      complements: selectedComplements,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  return (
    <Dialog fullWidth maxWidth="md" open={open && Boolean(product)} onClose={onClose}>
      {product && (
        <>
          <DialogTitle sx={{ pb: 1.5, pr: 6 }}>
            <Typography variant="h6" component="span" sx={{ display: 'block', fontWeight: 800 }}>
              {product.name}
              {product.variant ? ` (${product.variant})` : ''}
            </Typography>
            {product.description && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {product.description}
              </Typography>
            )}
            <IconButton
              onClick={onClose}
              aria-label="Fechar"
              sx={{ position: 'absolute', right: 12, top: 12 }}
            >
              <Iconify icon="mingcute:close-line" width={20} />
            </IconButton>
          </DialogTitle>

          <Divider />

          <DialogContent sx={{ p: 0 }}>
            <Scrollbar sx={{ maxHeight: { xs: '60vh', md: 480 }, px: 3, py: 2.5 }}>
              <ProductComplementsSelector
                groups={groups}
                selections={selections}
                onChangeSelection={handleChangeSelection}
                onSelectSingle={handleSelectSingle}
              />

              <Box sx={{ mt: 2.5 }}>
                <Typography variant="subtitle2" sx={{ mb: 0.75, fontWeight: 700 }}>
                  Observação do item
                </Typography>
                <TextField
                  fullWidth
                  size="small"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ex.: sem cebola, bem assada"
                />
              </Box>
            </Scrollbar>
          </DialogContent>

          <Divider />

          <DialogActions
            sx={{
              px: 3,
              py: 2,
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
            }}
          >
            <Stack direction="row" alignItems="center" spacing={1}>
              <IconButton
                size="small"
                color="error"
                onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                disabled={qty <= 1}
                sx={{ border: (theme) => `1px solid ${theme.vars.palette.divider}` }}
              >
                <Iconify icon="eva:minus-fill" width={16} />
              </IconButton>

              <Typography
                variant="subtitle1"
                sx={{ minWidth: 28, textAlign: 'center', fontWeight: 800 }}
              >
                {qty}
              </Typography>

              <IconButton
                size="small"
                color="primary"
                onClick={() => setQty((prev) => prev + 1)}
                sx={{ border: (theme) => `1px solid ${theme.vars.palette.divider}` }}
              >
                <Iconify icon="eva:plus-fill" width={16} />
              </IconButton>
            </Stack>

            <Stack direction="row" alignItems="center" spacing={1.5}>
              {!validation.valid && (
                <Typography variant="caption" color="error.main" sx={{ fontWeight: 600 }}>
                  Obrigatório: {validation.missingGroups[0]}
                </Typography>
              )}

              <Button
                variant="contained"
                color="success"
                size="large"
                disabled={!validation.valid}
                onClick={handleConfirm}
                sx={{ fontWeight: 800, px: 3 }}
              >
                Salvar · {fCurrency(totalPrice)}
              </Button>
            </Stack>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}
