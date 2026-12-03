import type { Batch } from 'src/api/firestore/batches';
import type { Product } from 'src/api/firestore/products';

import { useMemo, useState, useCallback } from 'react';

import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import Dialog from '@mui/material/Dialog';
import Tooltip from '@mui/material/Tooltip';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';
import InputAdornment from '@mui/material/InputAdornment';

import { fNumber, fCurrency } from 'src/utils/format-number';
import { getEffectiveProductPrice } from 'src/utils/product-pricing';

import { useTranslate } from 'src/locales';
import { varAlpha } from 'src/theme/styles';

import { Label } from 'src/components/label';
import { Iconify } from 'src/components/iconify';
import { Scrollbar } from 'src/components/scrollbar';
import { SearchNotFound } from 'src/components/search-not-found';
import { ProductImageBadges } from 'src/components/product-badges/product-image-badges';

import { pickFifoBatch } from './pos-calculator';

// ----------------------------------------------------------------------

type Props = {
  open: boolean;
  onClose: () => void;
  products: Product[];
  batches: Batch[];
  onSelectProduct: (product: Product) => void;
  /** productId → qty already in POS cart (highlight selected tiles). */
  cartQtyByProductId?: Record<string, number>;
  action?: React.ReactNode;
};

export function ProductListDialog({
  open,
  onClose,
  products,
  batches,
  onSelectProduct,
  cartQtyByProductId = {},
  action,
}: Props) {
  const { t } = useTranslate('common');
  const [searchQuery, setSearchQuery] = useState('');

  const dataFiltered = useMemo(
    () =>
      products.filter((p) => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.ean && p.ean.toLowerCase().includes(q)) ||
          (p.category && p.category.toLowerCase().includes(q)) ||
          (p.variant && p.variant.toLowerCase().includes(q))
        );
      }),
    [products, searchQuery]
  );

  const notFound = !dataFiltered.length && !!searchQuery;

  const handleSelect = useCallback(
    (product: Product) => {
      onSelectProduct(product);
    },
    [onSelectProduct]
  );

  return (
    <Dialog fullWidth maxWidth="lg" open={open} onClose={onClose}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ p: 3, pr: 2 }}
      >
        <Box>
          <Typography variant="h6">{t('pos.catalogTitle')}</Typography>
          <Typography variant="caption" color="text.secondary">
            {t('pos.catalogHint')}
          </Typography>
        </Box>

        <Stack direction="row" spacing={1}>
          {action}
          <Tooltip title={t('pos.closeCatalog')}>
            <IconButton onClick={onClose} aria-label={t('pos.closeCatalog')}>
              <Iconify icon="solar:close-bold" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      <Stack sx={{ px: 3, pb: 2 }}>
        <TextField
          autoFocus
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t('pos.catalogSearchPlaceholder')}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <Iconify icon="eva:search-fill" sx={{ color: 'text.disabled' }} />
              </InputAdornment>
            ),
          }}
        />
      </Stack>

      {notFound ? (
        <SearchNotFound query={searchQuery} sx={{ px: 3, pt: 5, pb: 10 }} />
      ) : (
        <Scrollbar sx={{ px: 3, pb: 3, maxHeight: { xs: 520, md: 640 } }}>
          <Box
            sx={{
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: 'repeat(2, minmax(0, 1fr))',
                sm: 'repeat(3, minmax(0, 1fr))',
                md: 'repeat(4, minmax(0, 1fr))',
                lg: 'repeat(5, minmax(0, 1fr))',
              },
            }}
          >
            {dataFiltered.map((prod) => {
              const fifo = pickFifoBatch(batches, prod.id);
              const totalStock = batches
                .filter((b) => b.active && b.productId === prod.id && b.remainingQty > 0)
                .reduce((acc, b) => acc + b.remainingQty, 0);
              const pricing = getEffectiveProductPrice(prod);
              const cartQty = cartQtyByProductId[prod.id] ?? 0;
              const inCart = cartQty > 0;

              return (
                <ButtonBase
                  key={prod.id}
                  onClick={() => handleSelect(prod)}
                  sx={{
                    p: 1.5,
                    width: 1,
                    minHeight: 220,
                    borderRadius: 2,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'stretch',
                    textAlign: 'left',
                    color: 'text.primary',
                    bgcolor: 'background.paper',
                    border: (theme) =>
                      `1px solid ${
                        inCart
                          ? theme.vars.palette.primary.main
                          : theme.vars.palette.divider
                      }`,
                    ...(inCart && {
                      bgcolor: 'action.selected',
                      boxShadow: (theme) =>
                        `inset 0 0 0 1px ${varAlpha(theme.vars.palette.primary.mainChannel, 0.48)}`,
                    }),
                    transition: (theme) =>
                      theme.transitions.create(['border-color', 'background-color', 'box-shadow'], {
                        duration: theme.transitions.duration.shorter,
                      }),
                    '&:hover': {
                      bgcolor: (theme) =>
                        inCart
                          ? varAlpha(theme.vars.palette.primary.mainChannel, 0.16)
                          : 'action.hover',
                      borderColor: 'primary.main',
                    },
                    '&:active': {
                      transform: 'scale(0.98)',
                    },
                  }}
                >
                  <Box
                    sx={{
                      position: 'relative',
                      width: 1,
                      aspectRatio: '1 / 1',
                      mb: 1.25,
                      borderRadius: 1.5,
                      overflow: 'hidden',
                      bgcolor: 'background.neutral',
                    }}
                  >
                    <Avatar
                      src={prod.imageUrl}
                      variant="rounded"
                      sx={{
                        width: 1,
                        height: 1,
                        borderRadius: 0,
                        bgcolor: 'background.neutral',
                        color: 'text.secondary',
                        '& img': { objectFit: 'cover' },
                      }}
                    >
                      <Iconify icon="solar:box-minimalistic-bold" width={40} />
                    </Avatar>

                    {/* Temp left · discount right (ProductImageBadges) — no overlap */}
                    <ProductImageBadges
                      compact
                      isCombo={prod.isCombo}
                      discountBadge={pricing.discountBadge}
                      servingTemperature={prod.servingTemperature}
                    />

                    {inCart && (
                      <Label
                        color="primary"
                        variant="soft"
                        sx={{
                          position: 'absolute',
                          bottom: 8,
                          right: 8,
                          zIndex: 2,
                          height: 24,
                          px: 0.75,
                        }}
                      >
                        <Iconify icon="eva:checkmark-fill" width={14} sx={{ mr: 0.25 }} />
                        {t('pos.inCartQty', {
                          defaultValue: '{{qty}} no carrinho',
                          qty: cartQty,
                        })}
                      </Label>
                    )}
                  </Box>

                  <Typography
                    variant="subtitle2"
                    sx={{
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      minHeight: 40,
                      lineHeight: 1.25,
                    }}
                  >
                    {prod.name}
                    {prod.variant ? ` (${prod.variant})` : ''}
                  </Typography>

                  <Typography
                    variant="caption"
                    color="text.secondary"
                    sx={{ mt: 0.5, display: 'block' }}
                  >
                    {prod.sku}
                    {totalStock > 0 ? ` · ${fNumber(totalStock)} ${prod.unit}` : ''}
                  </Typography>

                  {!fifo && (
                    <Typography variant="caption" color="warning.main" sx={{ display: 'block' }}>
                      {t('pos.noBatchAvailable')}
                    </Typography>
                  )}

                  <Box sx={{ flexGrow: 1 }} />

                  <Stack direction="row" alignItems="baseline" spacing={0.75} sx={{ mt: 1 }}>
                    {pricing.hasDiscount ? (
                      <>
                        <Typography
                          variant="caption"
                          sx={{ textDecoration: 'line-through', color: 'text.disabled' }}
                        >
                          {fCurrency(pricing.basePrice)}
                        </Typography>
                        <Typography variant="subtitle1" color="success.main" sx={{ fontWeight: 700 }}>
                          {fCurrency(pricing.effectivePrice)}
                        </Typography>
                      </>
                    ) : (
                      <Typography variant="subtitle1" color="primary.main" sx={{ fontWeight: 700 }}>
                        {fCurrency(prod.salePrice ?? 0)}
                      </Typography>
                    )}
                  </Stack>
                </ButtonBase>
              );
            })}
          </Box>
        </Scrollbar>
      )}
    </Dialog>
  );
}
