import type { PublicStorefrontComplementGroup } from 'src/api/firestore/online-orders';

import { useMemo, useState } from 'react';

import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Divider from '@mui/material/Divider';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ButtonBase from '@mui/material/ButtonBase';
import InputAdornment from '@mui/material/InputAdornment';

import { fCurrency } from 'src/utils/format-number';
import { normalizeSearchText } from 'src/utils/smart-product-search';

import { varAlpha } from 'src/theme/styles';

import { Iconify } from 'src/components/iconify';

import {
  validateGroupSelection,
  getEffectiveOptionPrice,
  normalizeComplementGroupRules,
} from 'src/sections/inventory/product/complement-rules';

// ----------------------------------------------------------------------

export type ProductComplementsSelectorProps = {
  groups: PublicStorefrontComplementGroup[];
  selections: Record<string, Record<string, number>>;
  onChangeSelection: (groupId: string, optionId: string, nextQty: number) => void;
  onSelectSingle: (groupId: string, optionId: string) => void;
};

function getGroupRuleSubtitle(group: PublicStorefrontComplementGroup): string {
  const norm = normalizeComplementGroupRules(group);
  if (!norm.allowMultiple) {
    return norm.required ? 'Escolha 1 opção' : 'Escolha até 1 opção';
  }
  const unitLabel = norm.allowRepeat ? 'unidades' : 'opções';
  if (norm.minSelections > 0 && norm.minSelections === norm.maxSelections) {
    return `Escolha ${norm.minSelections} ${unitLabel}`;
  }
  if (norm.minSelections > 0) {
    return `Escolha de ${norm.minSelections} a ${norm.maxSelections} ${unitLabel}`;
  }
  return `Escolha até ${norm.maxSelections} ${unitLabel}`;
}

export function ProductComplementsSelector({
  groups,
  selections,
  onChangeSelection,
  onSelectSingle,
}: ProductComplementsSelectorProps) {
  const [search, setSearch] = useState('');

  const filteredGroups = useMemo(() => {
    const normQuery = normalizeSearchText(search);
    return groups
      .map((group) => {
        const activeOptions = group.options.filter((opt) => opt.active);
        const visibleOptions = !normQuery
          ? activeOptions
          : activeOptions.filter((opt) => {
              const haystack = normalizeSearchText(`${opt.name} ${opt.description || ''}`);
              return haystack.includes(normQuery);
            });
        return {
          group,
          options: visibleOptions,
        };
      })
      .filter((entry) => entry.options.length > 0);
  }, [groups, search]);

  if (groups.length === 0) {
    return null;
  }

  return (
    <Stack spacing={2} sx={{ mb: 2 }}>
      <TextField
        size="small"
        fullWidth
        placeholder="Pesquisar"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Iconify icon="eva:search-fill" width={18} sx={{ color: 'text.disabled' }} />
            </InputAdornment>
          ),
          endAdornment: search ? (
            <InputAdornment position="end">
              <IconButton
                size="small"
                aria-label="Limpar busca"
                onClick={() => setSearch('')}
                edge="end"
              >
                <Iconify icon="mingcute:close-line" width={16} />
              </IconButton>
            </InputAdornment>
          ) : undefined,
        }}
      />

      {filteredGroups.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 2 }}>
          Nenhuma opção encontrada para &quot;{search}&quot;.
        </Typography>
      ) : (
        filteredGroups.map(({ group, options }) => {
          const norm = normalizeComplementGroupRules(group);
          const groupSelections = selections[group.id] || {};
          const validation = validateGroupSelection(group, groupSelections);
          const { totalSelected } = validation;
          const isSatisfied = norm.required
            ? validation.valid
            : validation.valid && totalSelected > 0;
          const reachedMax = totalSelected >= norm.maxSelections;

          return (
            <Box
              key={group.id}
              sx={{
                borderRadius: 1.5,
                overflow: 'hidden',
                border: (theme) =>
                  `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.16)}`,
              }}
            >
              {/* Cabeçalho do grupo */}
              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                spacing={1}
                sx={{
                  px: 1.5,
                  py: 1.25,
                  bgcolor: 'background.neutral',
                }}
              >
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700 }} noWrap>
                    {group.name}
                  </Typography>
                  <Stack
                    direction="row"
                    spacing={0.75}
                    alignItems="center"
                    flexWrap="wrap"
                    sx={{ mt: 0.25 }}
                  >
                    {norm.required && (
                      <Chip
                        size="small"
                        label="Obrigatório"
                        color={isSatisfied ? 'success' : 'warning'}
                        variant="soft"
                        sx={{ height: 20, fontSize: 11, fontWeight: 700 }}
                      />
                    )}
                    <Typography variant="caption" color="text.secondary">
                      {getGroupRuleSubtitle(group)}
                    </Typography>
                  </Stack>
                </Box>

                <Chip
                  size="small"
                  label={`${totalSelected} / ${norm.maxSelections}`}
                  color={isSatisfied ? 'success' : 'default'}
                  variant={isSatisfied ? 'filled' : 'soft'}
                  sx={{
                    height: 24,
                    fontSize: 12,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                />
              </Stack>

              {/* Opções do grupo */}
              <Stack divider={<Divider sx={{ borderStyle: 'dashed' }} />}>
                {options.map((option) => {
                  const qty = Math.max(0, Math.floor(Number(groupSelections[option.id]) || 0));
                  const isSelected = qty > 0;
                  const effectivePrice = getEffectiveOptionPrice(group, option);
                  const canIncrement = !reachedMax;

                  return (
                    <Stack
                      key={option.id}
                      direction="row"
                      alignItems="center"
                      spacing={1.5}
                      sx={{
                        px: 1.5,
                        py: 1.25,
                        bgcolor: isSelected
                          ? (theme) => varAlpha(theme.vars.palette.primary.mainChannel, 0.04)
                          : 'background.paper',
                      }}
                    >
                      {option.imageUrl && (
                        <Box
                          component="img"
                          src={option.imageUrl}
                          alt={option.name}
                          loading="lazy"
                          sx={{
                            width: 56,
                            height: 56,
                            borderRadius: 1.25,
                            objectFit: 'cover',
                            flexShrink: 0,
                            bgcolor: 'background.neutral',
                            border: (theme) =>
                              `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.14)}`,
                          }}
                        />
                      )}

                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>
                          {option.name}
                        </Typography>

                        {option.description && (
                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              display: '-webkit-box',
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: 'vertical',
                              overflow: 'hidden',
                              mt: 0.25,
                            }}
                          >
                            {option.description}
                          </Typography>
                        )}

                        <Typography
                          variant="caption"
                          sx={{
                            display: 'block',
                            mt: 0.35,
                            fontWeight: effectivePrice > 0 ? 700 : 500,
                            color: effectivePrice > 0 ? 'primary.main' : 'text.secondary',
                          }}
                        >
                          {effectivePrice > 0 ? `+${fCurrency(effectivePrice)}` : 'Grátis'}
                        </Typography>
                      </Box>

                      {/* Controle à direita */}
                      <Box sx={{ flexShrink: 0 }}>
                        {!norm.allowMultiple ? (
                          <ButtonBase
                            aria-label={`Selecionar ${option.name}`}
                            onClick={() => onSelectSingle(group.id, option.id)}
                            sx={{
                              width: 28,
                              height: 28,
                              borderRadius: '50%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              border: (theme) =>
                                `2px solid ${
                                  isSelected
                                    ? theme.vars.palette.primary.main
                                    : varAlpha(theme.vars.palette.grey['500Channel'], 0.4)
                                }`,
                              bgcolor: isSelected ? 'primary.main' : 'transparent',
                              color: isSelected ? 'common.white' : 'transparent',
                              transition: 'all 0.15s ease',
                            }}
                          >
                            {isSelected && <Iconify icon="eva:checkmark-fill" width={16} />}
                          </ButtonBase>
                        ) : !norm.allowRepeat ? (
                          <IconButton
                            size="small"
                            aria-label={
                              isSelected ? `Remover ${option.name}` : `Adicionar ${option.name}`
                            }
                            disabled={!isSelected && !canIncrement}
                            onClick={() =>
                              onChangeSelection(group.id, option.id, isSelected ? 0 : 1)
                            }
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: 1,
                              border: (theme) =>
                                `1px solid ${
                                  isSelected
                                    ? theme.vars.palette.primary.main
                                    : varAlpha(theme.vars.palette.grey['500Channel'], 0.28)
                                }`,
                              bgcolor: isSelected ? 'primary.main' : 'background.paper',
                              color: isSelected ? 'common.white' : 'primary.main',
                              '&:hover': {
                                bgcolor: isSelected
                                  ? 'primary.dark'
                                  : (theme) =>
                                      varAlpha(theme.vars.palette.primary.mainChannel, 0.08),
                              },
                            }}
                          >
                            <Iconify
                              icon={isSelected ? 'eva:checkmark-fill' : 'eva:plus-fill'}
                              width={18}
                            />
                          </IconButton>
                        ) : qty === 0 ? (
                          <IconButton
                            size="small"
                            aria-label={`Adicionar ${option.name}`}
                            disabled={!canIncrement}
                            onClick={() => onChangeSelection(group.id, option.id, 1)}
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: 1,
                              border: (theme) =>
                                `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.28)}`,
                              bgcolor: 'background.paper',
                              color: 'primary.main',
                              '&:hover': {
                                bgcolor: (theme) =>
                                  varAlpha(theme.vars.palette.primary.mainChannel, 0.08),
                              },
                            }}
                          >
                            <Iconify icon="eva:plus-fill" width={18} />
                          </IconButton>
                        ) : (
                          <Stack
                            direction="row"
                            alignItems="center"
                            spacing={0.5}
                            sx={{
                              px: 0.5,
                              py: 0.25,
                              borderRadius: 10,
                              border: (theme) =>
                                `1px solid ${varAlpha(theme.vars.palette.primary.mainChannel, 0.36)}`,
                              bgcolor: 'background.paper',
                            }}
                          >
                            <IconButton
                              size="small"
                              aria-label={`Diminuir ${option.name}`}
                              onClick={() => onChangeSelection(group.id, option.id, qty - 1)}
                              sx={{ width: 24, height: 24, color: 'primary.main' }}
                            >
                              <Iconify icon="eva:minus-fill" width={14} />
                            </IconButton>

                            <Typography
                              variant="subtitle2"
                              sx={{ minWidth: 18, textAlign: 'center', fontWeight: 700 }}
                            >
                              {qty}
                            </Typography>

                            <IconButton
                              size="small"
                              aria-label={`Aumentar ${option.name}`}
                              disabled={!canIncrement}
                              onClick={() => onChangeSelection(group.id, option.id, qty + 1)}
                              sx={{ width: 24, height: 24, color: 'primary.main' }}
                            >
                              <Iconify icon="eva:plus-fill" width={14} />
                            </IconButton>
                          </Stack>
                        )}
                      </Box>
                    </Stack>
                  );
                })}
              </Stack>
            </Box>
          );
        })
      )}
    </Stack>
  );
}
