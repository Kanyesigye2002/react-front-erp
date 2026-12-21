import type { SelectedProductComplement } from 'src/sections/inventory/product/complement-rules';
import type {
  TableAttentionResult,
  PublicStorefrontProduct,
  PublicTableSessionStatus,
  PublicStorefrontComplementGroup,
} from 'src/api/firestore/online-orders';

import { useParams, useNavigate } from 'react-router-dom';
import { useRef, useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Alert from '@mui/material/Alert';
import Badge from '@mui/material/Badge';
import Drawer from '@mui/material/Drawer';
import Dialog from '@mui/material/Dialog';
import Button from '@mui/material/Button';
import Avatar from '@mui/material/Avatar';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import MenuList from '@mui/material/MenuList';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import ButtonBase from '@mui/material/ButtonBase';
import DialogTitle from '@mui/material/DialogTitle';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import DialogContent from '@mui/material/DialogContent';
import DialogActions from '@mui/material/DialogActions';
import BottomNavigation from '@mui/material/BottomNavigation';
import BottomNavigationAction from '@mui/material/BottomNavigationAction';

import { paths } from 'src/routes/paths';

import { formatCep } from 'src/utils/br-docs';
import { fCurrency } from 'src/utils/format-number';
import { getFirebaseErrorMessage } from 'src/utils/firebase-error';
import { getEffectiveProductPrice } from 'src/utils/product-pricing';
import { getHighlightParts, normalizeSearchText } from 'src/utils/smart-product-search';

import { useTranslate } from 'src/locales';
import { varAlpha } from 'src/theme/styles';
import { AvatarShape } from 'src/assets/illustrations';
import {
  placeOnlineOrderCf,
  requestTableAttentionCf,
  getPublicTableSessionStatusCf,
} from 'src/api/firestore/online-orders';

import { Image } from 'src/components/image';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { Lightbox, useLightBox } from 'src/components/lightbox';
import { usePopover, CustomPopover } from 'src/components/custom-popover';
import { PwaInstallButton } from 'src/components/pwa-install-button/pwa-install-button';
import { ProductImageBadges } from 'src/components/product-badges/product-image-badges';
import { PaymentMethodIcon, PaymentBrandLogos } from 'src/components/payment-method-icon';

import { IncrementerButton } from 'src/sections/product/components/incrementer-button';
import {
  validateGroupSelection,
  getEffectiveOptionPrice,
} from 'src/sections/inventory/product/complement-rules';

import { usePublicCart } from '../public-cart-context';
import { StorefrontSkeleton } from '../public-store-skeletons';
import { PublicStoreSearchBar } from '../public-store-search-bar';
import { usePublicStorefront } from '../public-storefront-context';
import { PublicTableOrderDialog } from '../public-table-order-dialog';
import { PublicTableTrackerDrawer } from '../public-table-tracker-drawer';
import { ProductComplementsSelector } from '../product-complements-selector';
import { PublicCustomerAccountDrawer } from '../public-customer-account-drawer';
import { PublicStoreSeoHead, buildStoreSharePayload } from '../public-store-seo-head';
import {
  PublicWaiterActionSheet,
  PublicWaiterTriggerButton,
} from '../public-waiter-action-sheet';
import {
  getVerifiedPublicCustomer,
  type VerifiedPublicCustomer,
} from '../public-customer-phone-auth';
import {
  CLOSED_REASON_KEY,
  getStoreOpenStatus,
  PAYMENT_METHOD_CONFIG,
  PUBLIC_STORE_MAX_WIDTH,
  getBannerDesktopAspectRatio,
} from '../public-store-helpers';

// ----------------------------------------------------------------------

export function PublicStorefrontView() {
  const { slug = '', tableCode = '' } = useParams();
  const navigate = useNavigate();
  const { t } = useTranslate('common');
  const cart = usePublicCart();

  const { store, loading, error: storeError } = usePublicStorefront(slug);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('all');

  // Perfil da Loja Drawer, Conta do Usuário Autenticado, Compartilhamento e Dropdown de Categorias
  const [profileOpen, setProfileOpen] = useState(false);
  const [accountDrawerOpen, setAccountDrawerOpen] = useState(false);
  const [verifiedCustomer, setVerifiedCustomer] = useState<VerifiedPublicCustomer | null>(() =>
    getVerifiedPublicCustomer(slug)
  );
  const sharePopover = usePopover();
  const categoryMenuPopover = usePopover();

  useEffect(() => {
    setVerifiedCustomer(getVerifiedPublicCustomer(slug));
  }, [slug]);

  // Modo Mesa (QR Code exclusivo — sem checkout, envia direto para Em Preparo no Kanban)
  const isTableMode = Boolean(tableCode);
  const tableDisplayNumber = tableCode.replace(/^mesa-/i, '') || tableCode;
  const [tableStatus, setTableStatus] = useState<PublicTableSessionStatus | null>(null);
  const [tableRefreshing, setTableRefreshing] = useState(false);
  const [tableOrderDialogOpen, setTableOrderDialogOpen] = useState(false);
  const [tableTrackerOpen, setTableTrackerOpen] = useState(false);
  const [waiterSheetOpen, setWaiterSheetOpen] = useState(false);
  const [callingWaiterBanner, setCallingWaiterBanner] = useState(false);
  const [tableSubmitting, setTableSubmitting] = useState(false);

  const tableRequesterStorageKey = `erp.publicTableRequester.${slug}.${tableCode}`;
  const [savedTableRequester, setSavedTableRequester] = useState<{
    firstName: string;
    phone: string;
  }>(() => {
    try {
      const raw = window.localStorage.getItem(`erp.publicTableRequester.${slug}.${tableCode}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { firstName: String(parsed.firstName || ''), phone: String(parsed.phone || '') };
      }
    } catch {
      // ignore storage errors
    }
    return { firstName: '', phone: '' };
  });

  const loadTableStatus = useCallback(
    async (silent = false, phoneOverride?: string) => {
      if (!slug || !tableCode) return;
      if (!silent) setTableRefreshing(true);
      try {
        const phoneToUse = phoneOverride ?? savedTableRequester.phone;
        const res = await getPublicTableSessionStatusCf(
          slug,
          tableCode,
          phoneToUse || undefined
        );
        setTableStatus((prev) => {
          if (res.table.pendingAlert !== undefined) {
            return res;
          }
          return {
            ...res,
            table: {
              ...res.table,
              pendingAlert: prev?.table?.pendingAlert ?? null,
            },
          };
        });
      } catch {
        // table may not exist yet or function not deployed
      } finally {
        setTableRefreshing(false);
      }
    },
    [slug, tableCode, savedTableRequester.phone]
  );

  const applyOptimisticTableAlert = useCallback(
    (alert: TableAttentionResult) => {
      const pendingAlert = {
        id: alert.id,
        type: alert.type,
        createdAt: alert.createdAt || new Date().toISOString(),
      };
      setTableStatus((prev) => {
        if (!prev) {
          return {
            table: {
              id: alert.tableId,
              number: alert.tableNumber || tableDisplayNumber,
              area: alert.tableArea || undefined,
              qrCodeSlug: tableCode,
              status: 'occupied',
              pendingAlert,
            },
            session: null,
            orders: [],
          };
        }
        return {
          ...prev,
          table: {
            ...prev.table,
            pendingAlert,
          },
        };
      });
    },
    [tableCode, tableDisplayNumber]
  );

  const handleCallWaiterFromSheet = useCallback(async () => {
    if (!slug || !tableCode) return;
    setCallingWaiterBanner(true);
    try {
      const alert = await requestTableAttentionCf({
        slug,
        tableCode,
        attentionType: 'waiter_call',
        customerName: tableStatus?.session?.customerName,
        customerPhone: tableStatus?.session?.customerPhone || savedTableRequester.phone,
      });
      applyOptimisticTableAlert(alert);
      setWaiterSheetOpen(false);
      toast.success('Garçom chamado! Ele já está indo até a sua mesa.');
    } catch (error) {
      toast.error(getFirebaseErrorMessage(error, 'Não foi possível chamar o garçom.'));
    } finally {
      setCallingWaiterBanner(false);
    }
  }, [
    applyOptimisticTableAlert,
    savedTableRequester.phone,
    slug,
    tableCode,
    tableStatus?.session?.customerName,
    tableStatus?.session?.customerPhone,
  ]);

  useEffect(() => {
    if (!isTableMode) return undefined;
    loadTableStatus(true);
    const interval = window.setInterval(() => {
      loadTableStatus(true);
    }, 12000);
    return () => window.clearInterval(interval);
  }, [isTableMode, loadTableStatus]);

  // Modal de detalhe / personalização de produto
  const muiTheme = useTheme();
  const isMobile = useMediaQuery(muiTheme.breakpoints.down('sm'));
  const [selectedProduct, setSelectedProduct] = useState<PublicStorefrontProduct | null>(null);
  const [qty, setQty] = useState(1);
  const [itemNotes, setItemNotes] = useState('');
  const [complementSelections, setComplementSelections] = useState<
    Record<string, Record<string, number>>
  >({});
  const [bottomNav, setBottomNav] = useState<'home' | 'orders' | 'cart'>('home');

  // Slides do Lightbox para ampliação fullscreen das fotos dos produtos
  const lightboxSlides = useMemo(
    () =>
      (store?.products || [])
        .filter((p) => Boolean(p.imageUrl))
        .map((p) => ({
          src: p.imageUrl as string,
          alt: p.name,
          title: p.name,
          description: p.description || fCurrency(p.salePrice),
        })),
    [store?.products]
  );
  const lightbox = useLightBox(lightboxSlides);

  // Refs para Scrollspy e IntersectionObserver
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const isClickingRef = useRef(false);

  // Exibe erro caso a carga inicial do catálogo falhe
  useEffect(() => {
    if (storeError) {
      toast.error(getFirebaseErrorMessage(storeError, t('publicStore.loadError')));
    }
  }, [storeError, t]);

  // Lista de categorias distintas disponíveis (com "Mais Pedidos" primeiro quando houver destaques)
  const hasFeaturedProducts = useMemo(
    () => Boolean(store?.products?.some((p) => p.featured)),
    [store?.products]
  );

  const categoryOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    (store?.categoryOrder ?? []).forEach((name, index) => {
      const key = name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, index);
      }
    });
    return map;
  }, [store?.categoryOrder]);

  const compareCategoryNames = useCallback(
    (a: string, b: string) => {
      const idxA = categoryOrderMap.get(a.trim().toLowerCase());
      const idxB = categoryOrderMap.get(b.trim().toLowerCase());
      if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
      if (idxA !== undefined) return -1;
      if (idxB !== undefined) return 1;
      return a.localeCompare(b, 'pt-BR');
    },
    [categoryOrderMap]
  );

  const allCategories = useMemo(() => {
    if (!store?.products) return [];
    const set = new Set<string>();
    store.products.forEach((p) => {
      set.add(p.category || 'Outros');
    });
    const sorted = Array.from(set).sort(compareCategoryNames);
    if (hasFeaturedProducts) {
      return ['Mais Pedidos', ...sorted];
    }
    return sorted;
  }, [compareCategoryNames, hasFeaturedProducts, store?.products]);

  // Scrollspy com IntersectionObserver nativo
  useEffect(() => {
    if (!allCategories.length || searchQuery) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (isClickingRef.current) return;
        const intersecting = entries.filter((e) => e.isIntersecting);
        if (intersecting.length > 0) {
          intersecting.sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
          const topCat = intersecting[0].target.getAttribute('data-category');
          if (topCat) {
            setActiveCategory(topCat);
          }
        }
      },
      {
        root: null,
        rootMargin: '-120px 0px -60% 0px',
        threshold: [0, 0.2, 0.5],
      }
    );

    Object.values(sectionRefs.current).forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
    };
  }, [allCategories, searchQuery]);

  // Clique na aba de categoria para rolagem suave
  const handleCategoryClick = (cat: string) => {
    setActiveCategory(cat);
    isClickingRef.current = true;
    if (cat === 'all') {
      window.scrollTo({ top: 320, behavior: 'smooth' });
    } else {
      const el = sectionRefs.current[cat];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    setTimeout(() => {
      isClickingRef.current = false;
    }, 800);
  };

  // Filtragem inteligente de produtos por busca (sem acentos, multi-termo, estilo Algolia/iFood)
  const filteredProducts = useMemo(() => {
    if (!store?.products) return [];
    const normQuery = normalizeSearchText(searchQuery);
    if (!normQuery) return store.products;

    const tokens = normQuery.split(/\s+/).filter(Boolean);
    return store.products
      .map((p) => {
        const haystack = normalizeSearchText(
          `${p.name} ${p.description || ''} ${p.category || ''}`
        );
        const nameNorm = normalizeSearchText(p.name);
        const allMatch = tokens.every((tk) => haystack.includes(tk));
        if (!allMatch) return null;

        let score = 10;
        if (nameNorm.startsWith(normQuery)) score += 100;
        else if (nameNorm.includes(normQuery)) score += 60;
        else if (tokens.every((tk) => nameNorm.includes(tk))) score += 40;
        if (p.featured) score += 5;
        return { product: p, score };
      })
      .filter((item): item is { product: PublicStorefrontProduct; score: number } => item !== null)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.product);
  }, [store?.products, searchQuery]);

  // Agrupamento por categorias para exibição (incluindo seção "Mais Pedidos" quando não está buscando)
  const groupedCategories = useMemo(() => {
    const map = new Map<string, PublicStorefrontProduct[]>();
    filteredProducts.forEach((p) => {
      const cat = p.category || 'Outros';
      const list = map.get(cat) || [];
      list.push(p);
      map.set(cat, list);
    });
    const sortedEntries = Array.from(map.entries()).sort(([catA], [catB]) =>
      compareCategoryNames(catA, catB)
    );
    if (!searchQuery.trim() && hasFeaturedProducts) {
      const featuredList = filteredProducts.filter((p) => p.featured);
      if (featuredList.length > 0) {
        return [
          ['Mais Pedidos', featuredList] as [string, PublicStorefrontProduct[]],
          ...sortedEntries,
        ];
      }
    }
    return sortedEntries;
  }, [compareCategoryNames, filteredProducts, hasFeaturedProducts, searchQuery]);

  const storeStatus = useMemo(() => getStoreOpenStatus(store), [store]);

  const storefrontDeliveryFeeLabel = useMemo(() => {
    if (!store) return 'Grátis';
    const area = store.deliveryArea;
    if (area?.mode === 'radius' && Array.isArray(area.radiusTiers)) {
      const fees = area.radiusTiers
        .filter((tier) => tier.active !== false && Number.isFinite(tier.fee))
        .map((tier) => Number(tier.fee));
      if (fees.length > 0) {
        const minFee = Math.min(...fees);
        return minFee > 0 ? `A partir de ${fCurrency(minFee)}` : 'Grátis';
      }
    }
    if (area?.mode === 'neighborhood' && Array.isArray(area.neighborhoods)) {
      const fees = area.neighborhoods
        .filter((n) => n.active !== false && Number.isFinite(n.fee))
        .map((n) => Number(n.fee));
      if (fees.length > 0) {
        const minFee = Math.min(...fees);
        return minFee > 0 ? `A partir de ${fCurrency(minFee)}` : 'Grátis';
      }
    }
    return store.deliveryFee > 0 ? fCurrency(store.deliveryFee) : 'Grátis';
  }, [store]);

  // Grupos de complementos ativos vinculados a um produto
  const getProductComplementGroups = useCallback(
    (productId: string): PublicStorefrontComplementGroup[] =>
      (store?.complementGroups ?? [])
        .filter(
          (g) =>
            g.active !== false &&
            g.productIds.includes(productId) &&
            g.options.some((o) => o.active)
        )
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [store?.complementGroups]
  );

  const selectedProductGroups = useMemo(
    () => (selectedProduct ? getProductComplementGroups(selectedProduct.id) : []),
    [getProductComplementGroups, selectedProduct]
  );

  const complementValidationSummary = useMemo(() => {
    let allValid = true;
    let missingRequiredCount = 0;
    let complementsUnitTotal = 0;
    const selectedComplements: SelectedProductComplement[] = [];

    selectedProductGroups.forEach((group) => {
      const groupCounts = complementSelections[group.id] || {};
      const result = validateGroupSelection(group, groupCounts);
      if (!result.valid) {
        allValid = false;
        missingRequiredCount += result.missingCount;
      }

      group.options.forEach((opt) => {
        if (!opt.active) return;
        const optQty = Math.max(0, Math.floor(Number(groupCounts[opt.id]) || 0));
        if (optQty <= 0) return;
        const unitPrice = getEffectiveOptionPrice(group, opt);
        complementsUnitTotal += unitPrice * optQty;
        selectedComplements.push({
          groupId: group.id,
          groupName: group.name,
          optionId: opt.id,
          optionName: opt.name,
          qty: optQty,
          unitPrice,
        });
      });
    });

    complementsUnitTotal = Math.round(complementsUnitTotal * 100) / 100;

    return {
      allValid,
      missingRequiredCount,
      complementsUnitTotal,
      selectedComplements,
    };
  }, [complementSelections, selectedProductGroups]);

  const finalLineTotal = useMemo(() => {
    if (!selectedProduct) return 0;
    return (
      Math.round(
        (selectedProduct.salePrice + complementValidationSummary.complementsUnitTotal) * qty * 100
      ) / 100
    );
  }, [selectedProduct, complementValidationSummary.complementsUnitTotal, qty]);

  // Adicionar ou editar produto selecionado no carrinho
  const existingInCart = useMemo(
    () =>
      selectedProduct && selectedProductGroups.length === 0
        ? cart.lines.find((l) => l.productId === selectedProduct.id)
        : undefined,
    [cart.lines, selectedProduct, selectedProductGroups.length]
  );

  const handleOpenProduct = (product: PublicStorefrontProduct) => {
    const groups = getProductComplementGroups(product.id);
    setSelectedProduct(product);
    setComplementSelections({});
    if (groups.length === 0) {
      const existing = cart.lines.find((l) => l.productId === product.id);
      setQty(existing ? existing.qty : 1);
      setItemNotes(existing?.notes || '');
    } else {
      setQty(1);
      setItemNotes('');
    }
  };

  const handleChangeComplementSelection = useCallback(
    (groupId: string, optionId: string, nextQty: number) => {
      setComplementSelections((prev) => {
        const currentGroup = { ...(prev[groupId] || {}) };
        const clampedQty = Math.max(0, Math.floor(nextQty));
        if (clampedQty <= 0) {
          delete currentGroup[optionId];
        } else {
          currentGroup[optionId] = clampedQty;
        }
        return {
          ...prev,
          [groupId]: currentGroup,
        };
      });
    },
    []
  );

  const handleSelectSingleComplement = useCallback(
    (groupId: string, optionId: string) => {
      const group = selectedProductGroups.find((g) => g.id === groupId);
      setComplementSelections((prev) => {
        const currentQty = prev[groupId]?.[optionId] || 0;
        if (currentQty > 0 && group && !group.required) {
          return {
            ...prev,
            [groupId]: {},
          };
        }
        return {
          ...prev,
          [groupId]: { [optionId]: 1 },
        };
      });
    },
    [selectedProductGroups]
  );

  const handleConfirmAddProduct = () => {
    if (!selectedProduct) return;
    if (!complementValidationSummary.allValid) return;

    if (selectedProductGroups.length === 0 && existingInCart) {
      cart.updateLine(
        existingInCart.lineKey || selectedProduct.id,
        qty,
        itemNotes.trim() || undefined
      );
      toast.success('Sacola atualizada!');
    } else {
      cart.addLine(
        selectedProduct,
        qty,
        itemNotes.trim() || undefined,
        complementValidationSummary.selectedComplements.length > 0
          ? complementValidationSummary.selectedComplements
          : undefined
      );
      toast.success(`${selectedProduct.name} adicionado à sacola!`);
    }
    setSelectedProduct(null);
    setQty(1);
    setItemNotes('');
    setComplementSelections({});
  };

  const handleRemoveSelectedProduct = () => {
    if (!selectedProduct) return;
    cart.removeLine(existingInCart?.lineKey || selectedProduct.id);
    toast.info(`${selectedProduct.name} removido da sacola.`);
    setSelectedProduct(null);
    setQty(1);
    setItemNotes('');
    setComplementSelections({});
  };

  const isTableClosed =
    isTableMode &&
    (!store?.isOpen ||
      store?.acceptTableOrders === false ||
      tableStatus?.table?.acceptTableOrders === false);

  const isTablePaused =
    isTableMode && !isTableClosed && tableStatus?.table?.acceptingOrders === false;

  const isTableBlocked = isTableClosed || isTablePaused;

  const handleGoToCheckout = () => {
    if (isTableMode) {
      if (isTableBlocked) {
        toast.warning('Esta mesa não está recebendo pedidos neste momento.');
        return;
      }
      setTableOrderDialogOpen(true);
      return;
    }
    navigate(paths.publicStore.checkout(slug), { state: { store } });
  };

  const handleConfirmTableOrder = async (data: {
    firstName: string;
    phone: string;
    notes?: string;
  }) => {
    if (!store?.isOpen) {
      toast.error('A loja está fechada no momento.');
      return;
    }
    setTableSubmitting(true);
    try {
      const result = await placeOnlineOrderCf({
        slug,
        items: cart.lines.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          unitPrice: l.unitPrice,
          ...(l.complements?.length
            ? {
                complements: l.complements.map((c) => ({
                  groupId: c.groupId,
                  optionId: c.optionId,
                  qty: c.qty,
                })),
              }
            : {}),
          notes: l.notes,
        })),
        customerName: data.firstName,
        customerPhone: data.phone,
        deliveryType: 'table',
        tableCode,
        paymentMethod: 'cash',
        paymentChannel: 'on_delivery',
        notes: data.notes,
        origin: window.location.origin,
      });

      try {
        window.localStorage.setItem(
          tableRequesterStorageKey,
          JSON.stringify({ firstName: data.firstName, phone: data.phone })
        );
      } catch {
        // ignore storage errors
      }
      setSavedTableRequester({ firstName: data.firstName, phone: data.phone });

      cart.clear();
      setTableOrderDialogOpen(false);
      toast.success(
        `Pedido ${result.code} enviado para a cozinha! Sua comanda individual segue aberta.`
      );
      await loadTableStatus(true, data.phone);
      setTableTrackerOpen(true);
    } catch (error) {
      toast.error(getFirebaseErrorMessage(error, 'Erro ao enviar pedido da mesa'));
    } finally {
      setTableSubmitting(false);
    }
  };

  const sharePayload = useMemo(
    () => (store ? buildStoreSharePayload(store, slug) : null),
    [store, slug]
  );

  const handleNativeShare = async () => {
    sharePopover.onClose();
    if (!sharePayload) return;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: sharePayload.title,
          text: sharePayload.description,
          url: sharePayload.storeUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(sharePayload.whatsappText);
      toast.success('Link e descrição copiados! Agora é só colar e enviar.');
    } catch {
      toast.error('Não foi possível copiar o link.');
    }
  };

  const handleCopyShareText = async () => {
    sharePopover.onClose();
    if (!sharePayload) return;
    try {
      await navigator.clipboard.writeText(sharePayload.whatsappText);
      toast.success('Descrição e link da loja copiados!');
    } catch {
      toast.error('Não foi possível copiar.');
    }
  };

  const handleCopyLinkOnly = async () => {
    sharePopover.onClose();
    if (!sharePayload) return;
    try {
      await navigator.clipboard.writeText(sharePayload.storeUrl);
      toast.success('Link da loja copiado!');
    } catch {
      toast.error('Não foi possível copiar o link.');
    }
  };

  // --------------------------------------------------------------------
  // Estados de Carregamento (Skeleton) e Loja Não Encontrada
  // --------------------------------------------------------------------
  if (loading) {
    return <StorefrontSkeleton />;
  }

  if (!store) {
    return (
      <Box
        sx={{
          minHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          px: 3,
          textAlign: 'center',
        }}
      >
        <Iconify
          icon="solar:shop-2-bold-duotone"
          width={80}
          sx={{ color: 'text.disabled', mb: 2 }}
        />
        <Typography variant="h5" sx={{ mb: 1, fontWeight: 700 }}>
          Loja não encontrada
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 440 }}>
          Não encontramos nenhuma loja associada ao endereço informado. Verifique o link e tente
          novamente.
        </Typography>
      </Box>
    );
  }

  // --------------------------------------------------------------------
  // Render Principal do Cardápio
  // --------------------------------------------------------------------
  return (
    <Box
      component="main"
      sx={{ pb: 14, pt: { xs: 2, sm: 3 }, minHeight: '100vh', bgcolor: 'background.default' }}
    >
      {/* SEO Completo: Meta Tags Open Graph (WhatsApp/Banner), Twitter Card e JSON-LD de Produtos */}
      <PublicStoreSeoHead store={store} slug={slug} />

      <Box sx={{ maxWidth: PUBLIC_STORE_MAX_WIDTH, mx: 'auto', px: { xs: 2, sm: 3 } }}>
        {/* 1. Card de Identificação da Loja no estilo /dashboard/user/cards (AvatarShape + Cover + Avatar) */}
        <Card
          sx={{
            mb: 2.5,
            borderRadius: 2,
            textAlign: 'center',
            overflow: 'hidden',
            boxShadow: (theme) => theme.customShadows.z8,
            border: (theme) => `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.12)}`,
          }}
        >
          <Box sx={{ position: 'relative' }}>
            {/* Botão Menu do Usuário Autenticado (exclusivo para pedidos online — oculto no modo Mesa) */}
            {!isTableMode && verifiedCustomer && (
              <ButtonBase
                onClick={() => setAccountDrawerOpen(true)}
                sx={{
                  position: 'absolute',
                  top: 12,
                  left: 12,
                  zIndex: 12,
                  pr: 1.5,
                  pl: 0.5,
                  py: 0.5,
                  borderRadius: 99,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  color: '#fff',
                  bgcolor: 'rgba(18, 25, 38, 0.64)',
                  backdropFilter: 'blur(8px)',
                  '&:hover': { bgcolor: 'rgba(18, 25, 38, 0.82)' },
                }}
              >
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    fontSize: 13,
                    fontWeight: 800,
                    bgcolor: 'primary.main',
                    color: '#fff',
                  }}
                >
                  {(verifiedCustomer.firstName || verifiedCustomer.fullName || 'C')
                    .charAt(0)
                    .toUpperCase()}
                </Avatar>
                <Typography variant="caption" sx={{ fontWeight: 700, color: '#fff' }}>
                  {verifiedCustomer.firstName || 'Minha Conta'}
                </Typography>
                <Iconify icon="solar:verified-check-bold" width={15} sx={{ color: 'success.light' }} />
              </ButtonBase>
            )}

            {/* Ações flutuantes sobre o banner: Instalar App, WhatsApp, Instagram e Compartilhar */}
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{
                position: 'absolute',
                top: 12,
                right: 12,
                zIndex: 12,
              }}
            >
              <PwaInstallButton variant="button" label="Instalar" />
              {store.whatsapp && (
                <Tooltip title="Falar no WhatsApp">
                  <IconButton
                    component="a"
                    href={`https://wa.me/${store.whatsapp.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    size="small"
                    sx={{
                      width: 36,
                      height: 36,
                      color: '#fff',
                      bgcolor: 'rgba(18, 25, 38, 0.56)',
                      backdropFilter: 'blur(8px)',
                      '&:hover': { bgcolor: '#25D366' },
                    }}
                  >
                    <Iconify icon="ic:baseline-whatsapp" width={20} />
                  </IconButton>
                </Tooltip>
              )}

              {store.instagramUrl && (
                <Tooltip title="Instagram">
                  <IconButton
                    component="a"
                    href={
                      store.instagramUrl.startsWith('http')
                        ? store.instagramUrl
                        : `https://instagram.com/${store.instagramUrl.replace(/^@/, '')}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    size="small"
                    sx={{
                      width: 36,
                      height: 36,
                      color: '#fff',
                      bgcolor: 'rgba(18, 25, 38, 0.56)',
                      backdropFilter: 'blur(8px)',
                      '&:hover': { bgcolor: '#E1306C' },
                    }}
                  >
                    <Iconify icon="mdi:instagram" width={20} />
                  </IconButton>
                </Tooltip>
              )}

              <Tooltip title="Compartilhar loja">
                <IconButton
                  onClick={sharePopover.onOpen}
                  aria-label="Compartilhar loja"
                  size="small"
                  sx={{
                    width: 36,
                    height: 36,
                    color: '#fff',
                    bgcolor: 'rgba(18, 25, 38, 0.56)',
                    backdropFilter: 'blur(8px)',
                    '&:hover': { bgcolor: 'primary.main' },
                  }}
                >
                  <Iconify icon="solar:share-bold" width={18} />
                </IconButton>
              </Tooltip>
            </Stack>

            <AvatarShape
              sx={{
                left: 0,
                right: 0,
                zIndex: 10,
                mx: 'auto',
                bottom: -26,
                position: 'absolute',
              }}
            />

            <Avatar
              alt={store.storeName}
              src={store.logoUrl}
              sx={{
                width: 68,
                height: 68,
                zIndex: 11,
                left: 0,
                right: 0,
                bottom: -34,
                mx: 'auto',
                position: 'absolute',
                bgcolor: 'background.paper',
                color: 'primary.darker',
                fontWeight: 800,
                fontSize: 24,
                boxShadow: (theme) => theme.customShadows.z8,
                '& img': {
                  objectFit: store.logoFit === 'contain' ? 'contain' : 'cover',
                },
              }}
            >
              {store.storeName.charAt(0).toUpperCase()}
            </Avatar>

            {store.bannerUrl ? (
              store.bannerFit === 'contain' ? (
                <Image
                  src={store.bannerUrl}
                  alt={store.storeName}
                  effect="blur"
                  sx={{
                    width: 1,
                    display: 'block',
                    '& img': {
                      height: 'auto',
                      objectFit: 'contain',
                    },
                  }}
                />
              ) : (
                <Box
                  sx={{
                    position: 'relative',
                    width: 1,
                    height: { xs: 190, sm: 'auto' },
                    aspectRatio: {
                      xs: 'auto',
                      sm: getBannerDesktopAspectRatio(store.bannerDesktopHeight),
                    },
                    overflow: 'hidden',
                  }}
                >
                  <Image
                    src={store.bannerUrl}
                    alt={store.storeName}
                    effect="blur"
                    sx={{
                      inset: 0,
                      position: 'absolute',
                      width: 1,
                      height: 1,
                      display: 'block',
                      '& img': {
                        objectFit: 'cover',
                        objectPosition: `${store.bannerPositionX ?? 50}% ${store.bannerPositionY ?? 50}%`,
                      },
                    }}
                  />
                  <Box
                    sx={{
                      inset: 0,
                      position: 'absolute',
                      pointerEvents: 'none',
                      background:
                        'linear-gradient(180deg, rgba(0,0,0,0) 65%, rgba(0,0,0,0.22) 100%)',
                    }}
                  />
                </Box>
              )
            ) : (
              <Box
                sx={{
                  height: { xs: 150, sm: 190 },
                  background: (theme) =>
                    `linear-gradient(135deg, ${theme.vars.palette.primary.darker} 0%, ${theme.vars.palette.primary.main} 100%)`,
                }}
              />
            )}
          </Box>

          <Box sx={{ pt: 6, px: 2.5, pb: 2.5 }}>
            {/* Nome da Loja (H1 semântico para SEO) */}
            <Typography component="h1" variant="h6" sx={{ fontWeight: 800, lineHeight: 1.3 }}>
              {store.storeName}
            </Typography>

            {store.description && (
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ mt: 0.75, maxWidth: 480, mx: 'auto' }}
              >
                {store.description}
              </Typography>
            )}

            {/* Banner Exclusivo da Mesa (QR Code) */}
            {isTableMode && (
              <Box
                sx={{
                  mt: 2,
                  p: 1.5,
                  borderRadius: 1.5,
                  bgcolor: (theme) =>
                    varAlpha(
                      isTableClosed
                        ? theme.vars.palette.error.mainChannel
                        : isTablePaused
                          ? theme.vars.palette.warning.mainChannel
                          : theme.vars.palette.primary.mainChannel,
                      isTableBlocked ? 0.12 : 0.08
                    ),
                  border: (theme) =>
                    `1.5px solid ${varAlpha(
                      isTableClosed
                        ? theme.vars.palette.error.mainChannel
                        : isTablePaused
                          ? theme.vars.palette.warning.mainChannel
                          : theme.vars.palette.primary.mainChannel,
                      isTableBlocked ? 0.6 : 0.32
                    )}`,
                }}
              >
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1.25}
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  justifyContent="space-between"
                >
                  <Stack direction="row" spacing={1.25} alignItems="center">
                    <Iconify
                      icon={
                        isTableClosed
                          ? 'solar:lock-keyhole-bold'
                          : isTablePaused
                            ? 'solar:pause-circle-bold'
                            : 'ic:round-table-restaurant'
                      }
                      width={26}
                      sx={{
                        color: isTableClosed
                          ? 'error.main'
                          : isTablePaused
                            ? 'warning.main'
                            : 'primary.main',
                        flexShrink: 0,
                      }}
                    />
                    <Box sx={{ textAlign: 'left' }}>
                      <Typography
                        variant="subtitle2"
                        sx={{
                          fontWeight: 800,
                          color: isTableClosed
                            ? 'error.main'
                            : isTablePaused
                              ? 'warning.main'
                              : 'text.primary',
                        }}
                      >
                        Você está na Mesa {tableStatus?.table?.number || tableDisplayNumber}
                        {isTableClosed
                          ? ' · Mesa Fechada'
                          : isTablePaused
                            ? ' · Pedidos Pausados'
                            : tableStatus?.session
                              ? ' · Comanda Aberta'
                              : ''}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {isTableClosed
                          ? 'O atendimento por mesa está fechado no momento. Procure o garçom ou aguarde o horário de funcionamento.'
                          : isTablePaused
                            ? 'Esta mesa está temporariamente pausada para novos pedidos. Procure o garçom se precisar de ajuda.'
                            : tableStatus?.session?.customerName
                              ? `Solicitante: ${tableStatus.session.customerName} · Parcial: ${fCurrency(tableStatus.session.total)}`
                              : 'Seus pedidos vão direto para a cozinha e a mesa permanece aberta.'}
                      </Typography>
                    </Box>
                  </Stack>

                  <Stack direction="row" spacing={1} alignItems="center" sx={{ flexShrink: 0 }}>
                    <PublicWaiterTriggerButton
                      activeAlert={tableStatus?.table?.pendingAlert ?? null}
                      onClick={() => setWaiterSheetOpen(true)}
                    />

                    <Button
                      variant="contained"
                      color={isTableClosed ? 'error' : isTablePaused ? 'warning' : 'primary'}
                      onClick={() => {
                        loadTableStatus(false);
                        setTableTrackerOpen(true);
                      }}
                      startIcon={<Iconify icon="solar:clipboard-list-bold" width={16} />}
                    >
                      Conta
                      {tableStatus?.orders?.length ? ` (${tableStatus.orders.length})` : ''}
                    </Button>
                  </Stack>
                </Stack>
              </Box>
            )}

            {/* Linha de Status: Aberto até 23h59 • Pedido mín. R$ ... • Mais informações */}
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="center"
              flexWrap="wrap"
              sx={{
                mt: 1,
                rowGap: 0.5,
                columnGap: 1,
                typography: 'caption',
                color: 'text.secondary',
              }}
            >
              {/* Status aberto com ponto centralizado */}
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box
                  sx={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    bgcolor: storeStatus.isOpen ? 'success.main' : 'warning.main',
                    boxShadow: storeStatus.isOpen
                      ? (theme) =>
                          `0 0 0 2px ${varAlpha(theme.vars.palette.success.mainChannel, 0.24)}`
                      : undefined,
                  }}
                />
                <Typography
                  component="span"
                  variant="caption"
                  sx={{
                    fontWeight: 700,
                    color: storeStatus.isOpen ? 'success.main' : 'warning.main',
                  }}
                >
                  {storeStatus.text}
                </Typography>
              </Stack>

              {!isTableMode && (
                <>
                  <Box component="span" sx={{ color: 'text.disabled' }}>
                    •
                  </Box>

                  {/* Pedido mínimo (apenas para catálogo online / delivery) */}
                  <Typography component="span" variant="caption">
                    {store.minOrderAmount && store.minOrderAmount > 0
                      ? `Pedido mín. ${fCurrency(store.minOrderAmount)}`
                      : 'Sem pedido mín.'}
                  </Typography>
                </>
              )}

              <Box component="span" sx={{ color: 'text.disabled' }}>
                •
              </Box>

              {/* Link para Mais Informações (Perfil da Loja) */}
              <ButtonBase
                onClick={() => setProfileOpen(true)}
                sx={{
                  typography: 'caption',
                  fontWeight: 700,
                  color: 'primary.main',
                  textDecoration: 'underline',
                  '&:hover': { color: 'primary.dark' },
                }}
              >
                Mais informações
              </ButtonBase>
            </Stack>

            {/* Faixa de Informações Rápidas (Tempo, Entrega, Retirada, WhatsApp) */}
            <Divider sx={{ my: 1.75, borderStyle: 'dashed' }} />

            <Stack
              direction="row"
              alignItems="center"
              justifyContent={isTableMode ? 'center' : 'space-between'}
              flexWrap="wrap"
              sx={{ gap: isTableMode ? 2 : 1, typography: 'caption', color: 'text.secondary' }}
            >
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Iconify icon="solar:clock-circle-bold" width={16} sx={{ color: 'info.main' }} />
                <span>~{store.estimatedMinutes} min</span>
              </Stack>

              {isTableMode ? (
                <Stack direction="row" spacing={0.5} alignItems="center">
                  <Iconify icon="ic:round-table-restaurant" width={16} sx={{ color: 'primary.main' }} />
                  <span>Consumo na mesa · Sem taxa de entrega</span>
                </Stack>
              ) : (
                <>
                  <Stack direction="row" spacing={0.5} alignItems="center">
                    <Iconify icon="solar:scooter-bold" width={16} sx={{ color: 'primary.main' }} />
                    <span>
                      Entrega: <strong>{storefrontDeliveryFeeLabel}</strong>
                    </span>
                  </Stack>

                  {store.acceptPickup && (
                    <Stack direction="row" spacing={0.5} alignItems="center">
                      <Iconify icon="solar:shop-bold" width={16} sx={{ color: 'success.main' }} />
                      <span>Retirada no balcão</span>
                    </Stack>
                  )}
                </>
              )}
            </Stack>

            {/* Alerta de motivo de fechamento caso a loja esteja fechada */}
            {!store.isOpen && store.closedReason && (
              <Alert severity="warning" sx={{ mt: 2, typography: 'caption', textAlign: 'left' }}>
                {t(CLOSED_REASON_KEY[store.closedReason] || 'publicStore.closedLabel')}
              </Alert>
            )}
          </Box>
        </Card>

        {/* 2. Fast Menu Sticky estilo iFood (Dropdown de Categorias + Busca Inteligente + Abas) */}
        <Box
          sx={{
            position: 'sticky',
            top: 0,
            zIndex: 1100,
            bgcolor: (theme) => alpha(theme.palette.background.default, 0.94),
            backdropFilter: 'blur(10px)',
            pt: 1.25,
            pb: 1.25,
            mb: 1.5,
            borderBottom: (theme) => `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.14)}`,
          }}
        >
          {/* Linha principal: Dropdown de Categorias + Busca animada no mobile / 50-50 no PC */}
          <PublicStoreSearchBar
            isMobile={isMobile}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeCategory={activeCategory}
            allCategories={allCategories}
            categoryMenuOpen={categoryMenuPopover.open}
            onOpenCategoryMenu={categoryMenuPopover.onOpen}
          />

          {/* Dropdown Menu de Categorias (marmita-dropdown-menu estilo iFood) */}
          <CustomPopover
            open={categoryMenuPopover.open}
            anchorEl={categoryMenuPopover.anchorEl}
            onClose={categoryMenuPopover.onClose}
            slotProps={{ arrow: { placement: 'top-left' } }}
          >
            <MenuList sx={{ minWidth: 230, maxHeight: 340, overflowY: 'auto' }}>
              <MenuItem
                selected={activeCategory === 'all'}
                onClick={() => {
                  categoryMenuPopover.onClose();
                  setSearchQuery('');
                  handleCategoryClick('all');
                }}
              >
                <Typography variant="subtitle2" sx={{ flexGrow: 1 }}>
                  Ver todo o cardápio
                </Typography>
              </MenuItem>
              <Divider sx={{ borderStyle: 'dashed', my: 0.5 }} />
              {allCategories.map((cat) => {
                const isActive = activeCategory === cat;
                return (
                  <MenuItem
                    key={cat}
                    selected={isActive}
                    onClick={() => {
                      categoryMenuPopover.onClose();
                      setSearchQuery('');
                      handleCategoryClick(cat);
                    }}
                    sx={{
                      fontWeight: isActive ? 700 : 500,
                      color: isActive ? 'primary.main' : 'text.primary',
                    }}
                  >
                    <Typography variant="body2" sx={{ flexGrow: 1, fontWeight: 'inherit' }}>
                      {cat}
                    </Typography>
                  </MenuItem>
                );
              })}
            </MenuList>
          </CustomPopover>
        </Box>

        {/* 3. Lista do Cardápio por Seções com Scrollspy */}
        {groupedCategories.length === 0 ? (
          <Box
            sx={{
              py: 8,
              textAlign: 'center',
              bgcolor: 'background.paper',
              borderRadius: 2,
              border: (theme) => `1px dashed ${theme.vars.palette.divider}`,
              px: 3,
            }}
          >
            <Iconify
              icon="solar:box-minimalistic-bold-duotone"
              width={56}
              sx={{ color: 'text.disabled', mb: 1.5 }}
            />
            <Typography variant="subtitle1">
              {searchQuery ? 'Nenhum produto encontrado' : 'Nenhum item disponível'}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {searchQuery
                ? `Não encontramos itens correspondentes a "${searchQuery}".`
                : 'Esta loja ainda não possui produtos ativos na vitrine online.'}
            </Typography>
          </Box>
        ) : (
          <Stack spacing={3.5} sx={{ mt: 1 }}>
            {groupedCategories.map(([categoryName, products]) => (
              <Box
                key={categoryName}
                id={`category-section-${categoryName}`}
                data-category={categoryName}
                ref={(el) => {
                  sectionRefs.current[categoryName] = el as HTMLDivElement | null;
                }}
                sx={{ scrollMarginTop: 148 }}
              >
                <Typography
                  variant="subtitle1"
                  sx={{
                    mb: 1.5,
                    fontWeight: 700,
                  }}
                >
                  {categoryName}
                </Typography>

                <Box
                  sx={{
                    display: 'grid',
                    gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
                    gap: 1.5,
                  }}
                >
                  {products.map((product) => {
                    const productTotalQtyInCart = cart.lines
                      .filter((l) => l.productId === product.id)
                      .reduce((sum, l) => sum + l.qty, 0);
                    const isInBag = productTotalQtyInCart > 0;
                    const productGroups = getProductComplementGroups(product.id);
                    const canOrder = store.isOpen && !isTableBlocked;

                    return (
                      <Card
                        key={product.id}
                        onClick={() => {
                          if (canOrder) handleOpenProduct(product);
                        }}
                        sx={{
                          p: 1.5,
                          borderRadius: 1.5,
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          cursor: canOrder ? 'pointer' : 'default',
                          bgcolor: isInBag
                            ? (theme) => varAlpha(theme.vars.palette.primary.mainChannel, 0.04)
                            : 'background.paper',
                          border: (theme) =>
                            isInBag
                              ? `1.5px solid ${theme.vars.palette.primary.main}`
                              : `1px solid ${varAlpha(theme.vars.palette.grey['500Channel'], 0.12)}`,
                          boxShadow: 'none',
                          transition: 'transform 0.15s, box-shadow 0.15s, border-color 0.15s',
                          '&:hover': canOrder
                            ? {
                                boxShadow: (theme) => theme.customShadows.z4,
                                borderColor: 'primary.main',
                              }
                            : undefined,
                        }}
                      >
                        <Stack direction="row" spacing={1.5} sx={{ flex: 1 }}>
                          {/* Foto do Produto com Badges Flutuantes (clicável para Lightbox fullscreen) */}
                          <Box
                            onClick={
                              product.imageUrl
                                ? (e) => {
                                    e.stopPropagation();
                                    lightbox.onOpen(product.imageUrl as string);
                                  }
                                : undefined
                            }
                            role={product.imageUrl ? 'button' : undefined}
                            tabIndex={product.imageUrl ? 0 : undefined}
                            aria-label={
                              product.imageUrl ? `Ampliar foto de ${product.name}` : undefined
                            }
                            onKeyDown={
                              product.imageUrl
                                ? (e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      lightbox.onOpen(product.imageUrl as string);
                                    }
                                  }
                                : undefined
                            }
                            sx={{
                              position: 'relative',
                              width: 92,
                              height: 92,
                              borderRadius: 1.25,
                              overflow: 'hidden',
                              flexShrink: 0,
                              bgcolor: 'background.neutral',
                              cursor: product.imageUrl ? 'zoom-in' : 'default',
                              '&:hover .zoom-hint': { opacity: 1 },
                            }}
                          >
                            {product.imageUrl ? (
                              <>
                                <Image
                                  src={product.imageUrl}
                                  alt={product.name}
                                  effect="blur"
                                  sx={{
                                    width: '100%',
                                    height: '100%',
                                    '& img': {
                                      transition: 'transform 0.2s',
                                      '&:hover': { transform: 'scale(1.04)' },
                                    },
                                  }}
                                />
                                <Box
                                  className="zoom-hint"
                                  sx={{
                                    position: 'absolute',
                                    right: 4,
                                    bottom: 4,
                                    width: 22,
                                    height: 22,
                                    borderRadius: '50%',
                                    bgcolor: 'rgba(0,0,0,0.55)',
                                    color: 'common.white',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    opacity: { xs: 0.85, sm: 0.65 },
                                    transition: 'opacity 0.2s',
                                    pointerEvents: 'none',
                                  }}
                                >
                                  <Iconify icon="eva:expand-fill" width={13} />
                                </Box>
                              </>
                            ) : (
                              <Box
                                sx={{
                                  width: '100%',
                                  height: '100%',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Iconify
                                  icon="solar:cup-paper-bold-duotone"
                                  width={36}
                                  sx={{ color: 'text.disabled' }}
                                />
                              </Box>
                            )}

                            <ProductImageBadges
                              compact
                              servingTemperature={product.servingTemperature}
                              discountBadge={
                                getEffectiveProductPrice({
                                  salePrice: product.originalPrice ?? product.salePrice,
                                  promoActive: product.promoActive,
                                  discountType: product.discountType,
                                  discountValue: product.discountValue,
                                }).discountBadge
                              }
                            />
                          </Box>

                          {/* Detalhes do Produto */}
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Stack direction="row" spacing={0.5} alignItems="center" flexWrap="wrap">
                              {product.isCombo && (
                                <Chip
                                  size="small"
                                  color="primary"
                                  label="Combo"
                                  sx={{ height: 18, fontSize: 10, fontWeight: 700 }}
                                />
                              )}
                              {product.featured && (
                                <Chip
                                  size="small"
                                  color="warning"
                                  label="Mais pedido"
                                  sx={{ height: 18, fontSize: 10, fontWeight: 700 }}
                                />
                              )}
                            </Stack>

                            <Typography
                              variant="subtitle2"
                              sx={{
                                fontWeight: 700,
                                mt: product.isCombo || product.featured ? 0.5 : 0,
                                display: '-webkit-box',
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                              }}
                            >
                              {getHighlightParts(product.name, searchQuery).map((part, pIdx) => (
                                <Box
                                  key={pIdx}
                                  component="span"
                                  sx={
                                    part.highlight
                                      ? {
                                          color: 'primary.main',
                                          bgcolor: (theme) =>
                                            varAlpha(theme.vars.palette.primary.mainChannel, 0.14),
                                          borderRadius: 0.5,
                                          px: 0.25,
                                        }
                                      : undefined
                                  }
                                >
                                  {part.text}
                                </Box>
                              ))}
                            </Typography>

                            {product.description && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                  mt: 0.5,
                                }}
                              >
                                {product.description}
                              </Typography>
                            )}

                            {product.servesCount && product.servesCount > 0 && (
                              <Typography
                                variant="caption"
                                color="text.disabled"
                                sx={{ display: 'block', mt: 0.25 }}
                              >
                                Serve {product.servesCount}{' '}
                                {product.servesCount === 1 ? 'pessoa' : 'pessoas'}
                              </Typography>
                            )}

                            <Stack
                              direction="row"
                              spacing={0.75}
                              alignItems="center"
                              justifyContent="space-between"
                              flexWrap="wrap"
                              sx={{ mt: 1, rowGap: 0.5 }}
                            >
                              <Stack direction="row" spacing={0.75} alignItems="baseline">
                                <Typography
                                  variant="subtitle2"
                                  color={
                                    product.promoActive &&
                                    product.originalPrice &&
                                    product.originalPrice > product.salePrice
                                      ? 'success.main'
                                      : 'primary.main'
                                  }
                                  sx={{ fontWeight: 800 }}
                                >
                                  {productGroups.length > 0
                                    ? `A partir de ${fCurrency(product.salePrice)}`
                                    : fCurrency(product.salePrice)}
                                </Typography>
                                {product.promoActive &&
                                  product.originalPrice &&
                                  product.originalPrice > product.salePrice && (
                                    <Typography
                                      variant="caption"
                                      sx={{ textDecoration: 'line-through', color: 'text.disabled' }}
                                    >
                                      {fCurrency(product.originalPrice)}
                                    </Typography>
                                  )}
                              </Stack>

                              {isInBag && (
                                <Chip
                                  size="small"
                                  color="primary"
                                  icon={<Iconify icon="solar:bag-check-bold" width={14} />}
                                  label={`${productTotalQtyInCart}x na sacola`}
                                  sx={{
                                    height: 22,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    '& .MuiChip-icon': { ml: 0.5, mr: -0.25 },
                                  }}
                                />
                              )}
                            </Stack>
                          </Box>
                        </Stack>
                      </Card>
                    );
                  })}
                </Box>
              </Box>
            ))}
          </Stack>
        )}
      </Box>

      {/* 4. Rodapé estilo App (Bottom Navigation: Início, Meus Pedidos e Carrinho) */}
      <Paper
        elevation={8}
        sx={{
          position: 'fixed',
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 1000,
          borderTopLeftRadius: { xs: 16, md: 0 },
          borderTopRightRadius: { xs: 16, md: 0 },
          borderBottomLeftRadius: 0,
          borderBottomRightRadius: 0,
          overflow: 'hidden',
          borderTop: (theme) => `1px solid ${theme.vars.palette.divider}`,
          bgcolor: 'background.paper',
          pb: {
            xs:
              typeof navigator !== 'undefined' && /iPhone/i.test(navigator.userAgent || '')
                ? 'max(4px, calc(env(safe-area-inset-bottom) + 0px))'
                : 'env(safe-area-inset-bottom)',
            md: 0,
          },
        }}
      >
        <Box sx={{ maxWidth: PUBLIC_STORE_MAX_WIDTH, mx: 'auto' }}>
          <BottomNavigation
            showLabels
            value={
              tableTrackerOpen ? 'orders' : tableOrderDialogOpen ? 'cart' : bottomNav
            }
            onChange={(_, newValue: 'home' | 'orders' | 'cart') => {
              if (newValue === 'home') {
                setBottomNav('home');
                setTableTrackerOpen(false);
                setTableOrderDialogOpen(false);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else if (newValue === 'orders') {
                setBottomNav('orders');
                if (isTableMode) {
                  loadTableStatus(false);
                  setTableTrackerOpen(true);
                } else {
                  navigate(paths.publicStore.orders(slug));
                }
              } else if (newValue === 'cart') {
                if (cart.itemCount > 0) {
                  setBottomNav('cart');
                  handleGoToCheckout();
                } else {
                  setBottomNav('home');
                  toast.info(
                    isTableMode
                      ? 'Adicione itens do cardápio para enviar à cozinha.'
                      : 'Seu carrinho está vazio. Adicione itens para finalizar.'
                  );
                }
              }
            }}
            sx={{
              height: 64,
              bgcolor: 'transparent',
              '& .MuiBottomNavigationAction-root': {
                position: 'relative',
                color: 'text.secondary',
                transition: (theme) =>
                  theme.transitions.create(['color'], {
                    duration: theme.transitions.duration.shortest,
                  }),
                '& .MuiBottomNavigationAction-label': {
                  fontSize: 11.5,
                  fontWeight: 500,
                  mt: 0.25,
                },
                '&.Mui-selected': {
                  color: 'primary.main',
                  '& .MuiBottomNavigationAction-label': {
                    fontSize: 11.5,
                    fontWeight: 700,
                  },
                  '&::before': {
                    content: '""',
                    position: 'absolute',
                    top: 0,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 36,
                    height: 3,
                    borderBottomLeftRadius: 3,
                    borderBottomRightRadius: 3,
                    bgcolor: 'primary.main',
                  },
                },
              },
            }}
          >
            <BottomNavigationAction
              value="home"
              label="Início"
              icon={
                <Iconify
                  icon={
                    !tableTrackerOpen && !tableOrderDialogOpen && bottomNav === 'home'
                      ? 'solar:home-2-bold'
                      : 'solar:home-2-linear'
                  }
                  width={26}
                />
              }
            />
            <BottomNavigationAction
              value="orders"
              label={isTableMode ? 'Comanda Mesa' : 'Pedidos'}
              icon={
                isTableMode && tableStatus?.orders?.length ? (
                  <Badge badgeContent={tableStatus.orders.length} color="primary">
                    <Iconify
                      icon={
                        tableTrackerOpen || bottomNav === 'orders'
                          ? 'solar:clipboard-list-bold'
                          : 'solar:clipboard-list-linear'
                      }
                      width={26}
                    />
                  </Badge>
                ) : (
                  <Iconify
                    icon={
                      tableTrackerOpen || bottomNav === 'orders'
                        ? 'solar:clipboard-list-bold'
                        : 'solar:clipboard-list-linear'
                    }
                    width={26}
                  />
                )
              }
            />
            <BottomNavigationAction
              value="cart"
              label={
                cart.itemCount > 0
                  ? isTableMode
                    ? `Enviar • ${fCurrency(cart.subtotal)}`
                    : fCurrency(cart.subtotal)
                  : isTableMode
                    ? 'Enviar Pedido'
                    : 'Carrinho'
              }
              icon={
                <Badge badgeContent={cart.itemCount} color="error">
                  <Iconify
                    icon={
                      tableOrderDialogOpen || bottomNav === 'cart'
                        ? 'solar:bag-3-bold'
                        : 'solar:bag-3-linear'
                    }
                    width={26}
                  />
                </Badge>
              }
            />
          </BottomNavigation>
        </Box>
      </Paper>

      {/* Modal de Envio Direto na Mesa (sem checkout) */}
      {isTableMode && (
        <PublicTableOrderDialog
          open={tableOrderDialogOpen}
          tableNumber={tableStatus?.table?.number || tableDisplayNumber}
          linkedCustomerName={tableStatus?.session?.customerName}
          linkedCustomerPhone={tableStatus?.session?.customerPhone}
          initialName={savedTableRequester.firstName}
          initialPhone={savedTableRequester.phone}
          lines={cart.lines}
          subtotal={cart.subtotal}
          submitting={tableSubmitting}
          onClose={() => {
            setTableOrderDialogOpen(false);
            setBottomNav('home');
          }}
          onConfirm={handleConfirmTableOrder}
        />
      )}

      {/* Drawer de Acompanhamento da Comanda / Fechar Conta da Mesa */}
      {isTableMode && slug && tableCode && (
        <PublicTableTrackerDrawer
          open={tableTrackerOpen}
          slug={slug}
          tableCode={tableCode}
          store={store}
          tableStatus={tableStatus}
          fallbackTableNumber={tableDisplayNumber}
          customerPhone={savedTableRequester.phone}
          refreshing={tableRefreshing}
          onRefresh={() => loadTableStatus(false)}
          onAlertCreated={applyOptimisticTableAlert}
          onOpenWaiterSheet={() => setWaiterSheetOpen(true)}
          onClose={() => {
            setTableTrackerOpen(false);
            setBottomNav('home');
          }}
        />
      )}

      {/* BottomSheet de Atendimento do Garçom (Chamar garçom / Fechar conta) */}
      {isTableMode && slug && tableCode && (
        <PublicWaiterActionSheet
          open={waiterSheetOpen}
          onClose={() => setWaiterSheetOpen(false)}
          tableNumber={tableStatus?.table?.number || tableDisplayNumber}
          activeAlert={tableStatus?.table?.pendingAlert ?? null}
          hasOrders={(tableStatus?.orders?.length ?? 0) > 0}
          callingWaiter={callingWaiterBanner}
          onCallWaiter={handleCallWaiterFromSheet}
          onRequestCloseBill={() => {
            loadTableStatus(false);
            setTableTrackerOpen(true);
          }}
        />
      )}

      {/* 5. Modal de Personalização e Quantidade do Item (Fullscreen no celular) */}
      <Dialog
        open={Boolean(selectedProduct)}
        onClose={() => setSelectedProduct(null)}
        fullScreen={isMobile}
        fullWidth
        maxWidth={selectedProductGroups.length > 0 ? 'sm' : 'xs'}
        PaperProps={{
          sx: isMobile
            ? {
                display: 'flex',
                flexDirection: 'column',
                height: '100dvh',
              }
            : undefined,
        }}
      >
        <DialogTitle
          sx={{
            pb: 1.5,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 1,
            borderBottom: isMobile
              ? (theme) => `1px solid ${theme.vars.palette.divider}`
              : 'none',
          }}
        >
          <Typography variant="h6" component="span" sx={{ fontWeight: 700 }} noWrap>
            {selectedProduct?.name}
          </Typography>
          <IconButton
            aria-label="Fechar"
            onClick={() => setSelectedProduct(null)}
            size="small"
            edge="end"
          >
            <Iconify icon="mingcute:close-line" width={22} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ flex: 1, pt: isMobile ? 2 : undefined }}>
          {selectedProduct?.imageUrl && (
            <Box
              onClick={() => lightbox.onOpen(selectedProduct.imageUrl as string)}
              role="button"
              tabIndex={0}
              aria-label={`Ampliar foto de ${selectedProduct.name}`}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  lightbox.onOpen(selectedProduct.imageUrl as string);
                }
              }}
              sx={{
                position: 'relative',
                width: '100%',
                height: isMobile ? 240 : 200,
                borderRadius: 1.5,
                overflow: 'hidden',
                mb: 2,
                cursor: 'zoom-in',
              }}
            >
              <Image
                src={selectedProduct.imageUrl}
                alt={selectedProduct.name}
                effect="blur"
                sx={{
                  width: '100%',
                  height: '100%',
                }}
              />
              <Box
                sx={{
                  position: 'absolute',
                  right: 10,
                  bottom: 10,
                  px: 1,
                  py: 0.5,
                  borderRadius: 1,
                  bgcolor: 'rgba(0,0,0,0.58)',
                  color: 'common.white',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 0.5,
                  typography: 'caption',
                  fontWeight: 600,
                }}
              >
                <Iconify icon="eva:expand-fill" width={14} />
                Ampliar
              </Box>
              <ProductImageBadges
                servingTemperature={selectedProduct.servingTemperature}
                isCombo={selectedProduct.isCombo}
                discountBadge={
                  getEffectiveProductPrice({
                    salePrice: selectedProduct.originalPrice ?? selectedProduct.salePrice,
                    promoActive: selectedProduct.promoActive,
                    discountType: selectedProduct.discountType,
                    discountValue: selectedProduct.discountValue,
                  }).discountBadge
                }
              />
            </Box>
          )}

          {selectedProduct?.servesCount && selectedProduct.servesCount > 0 && (
            <Chip
              size="small"
              variant="outlined"
              icon={<Iconify icon="solar:users-group-rounded-bold-duotone" width={15} />}
              label={`Serve ${selectedProduct.servesCount} ${selectedProduct.servesCount === 1 ? 'pessoa' : 'pessoas'}`}
              sx={{ mb: 1.5 }}
            />
          )}

          {selectedProduct?.description && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              {selectedProduct.description}
            </Typography>
          )}

          {selectedProduct?.isCombo &&
            selectedProduct.comboItems &&
            selectedProduct.comboItems.length > 0 && (
              <Box
                sx={{
                  p: 1.5,
                  mb: 2,
                  borderRadius: 1.25,
                  bgcolor: 'background.neutral',
                }}
              >
                <Typography variant="caption" sx={{ fontWeight: 700, display: 'block', mb: 0.75 }}>
                  Itens inclusos neste Combo:
                </Typography>
                <Stack spacing={0.5}>
                  {selectedProduct.comboItems.map((ci) => (
                    <Typography key={ci.productId} variant="caption" color="text.secondary">
                      • <strong>{ci.qty}x</strong> {ci.productName}
                    </Typography>
                  ))}
                </Stack>
              </Box>
            )}

          <Stack direction="row" spacing={1} alignItems="baseline" sx={{ mb: 2 }}>
            <Typography
              variant="h6"
              color={
                selectedProduct?.promoActive &&
                selectedProduct?.originalPrice &&
                selectedProduct.originalPrice > selectedProduct.salePrice
                  ? 'success.main'
                  : 'primary.main'
              }
              sx={{ fontWeight: 700 }}
            >
              {selectedProductGroups.length > 0
                ? `A partir de ${fCurrency(selectedProduct?.salePrice || 0)}`
                : fCurrency(selectedProduct?.salePrice || 0)}
            </Typography>
            {selectedProduct?.promoActive &&
              selectedProduct?.originalPrice &&
              selectedProduct.originalPrice > selectedProduct.salePrice && (
                <Typography
                  variant="body2"
                  sx={{ textDecoration: 'line-through', color: 'text.disabled' }}
                >
                  {fCurrency(selectedProduct.originalPrice)}
                </Typography>
              )}
          </Stack>

          <Divider sx={{ my: 2 }} />

          {selectedProductGroups.length > 0 && (
            <>
              <ProductComplementsSelector
                groups={selectedProductGroups}
                selections={complementSelections}
                onChangeSelection={handleChangeComplementSelection}
                onSelectSingle={handleSelectSingleComplement}
              />
              <Divider sx={{ my: 2 }} />
            </>
          )}

          {/* Campo de Observações do Item (tamanho normal, sem small) */}
          <TextField
            fullWidth
            multiline
            rows={2}
            label="Alguma observação?"
            placeholder="Ex: sem açúcar, bem gelado, levar guardanapos..."
            value={itemNotes}
            onChange={(e) => setItemNotes(e.target.value)}
            sx={{
              mb: 2
            }}
          />
        </DialogContent>

        <DialogActions
          sx={{
            px: 2.5,
            pt: 1.5,
            pb: isMobile
              ? typeof navigator !== 'undefined' && /iPhone/i.test(navigator.userAgent || '')
                ? 'max(28px, calc(16px + env(safe-area-inset-bottom)))'
                : 'calc(16px + env(safe-area-inset-bottom))'
              : 2.5,
            borderTop: (theme) => `1px solid ${theme.vars.palette.divider}`,
          }}
        >
          <Stack spacing={1} sx={{ width: '100%' }}>
            {!complementValidationSummary.allValid && (
              <Typography
                variant="caption"
                color="warning.main"
                sx={{ fontWeight: 600, textAlign: 'center' }}
              >
                {complementValidationSummary.missingRequiredCount > 0
                  ? `Faltam ${complementValidationSummary.missingRequiredCount} ${
                      complementValidationSummary.missingRequiredCount === 1
                        ? 'opção obrigatória'
                        : 'opções obrigatórias'
                    } para adicionar.`
                  : 'Verifique os limites de seleção dos complementos.'}
              </Typography>
            )}

            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ width: '100%' }}>
              <IncrementerButton
                size="medium"
                quantity={qty}
                onDecrease={() => setQty(Math.max(1, qty - 1))}
                onIncrease={() => setQty(qty + 1)}
                sx={{ height: 46, flexShrink: 0 }}
              />
              <Button
                fullWidth
                size="large"
                variant="contained"
                color="primary"
                disabled={!complementValidationSummary.allValid}
                onClick={handleConfirmAddProduct}
                sx={{ flex: 1, height: 46, whiteSpace: 'nowrap', fontWeight: 700 }}
              >
                {selectedProductGroups.length === 0 && existingInCart ? 'Atualizar' : 'Adicionar'}{' '}
                • {fCurrency(finalLineTotal)}
              </Button>
            </Stack>

            {selectedProductGroups.length === 0 && existingInCart && (
              <Button
                size="small"
                color="error"
                variant="text"
                onClick={handleRemoveSelectedProduct}
                startIcon={<Iconify icon="solar:trash-bin-trash-bold" width={16} />}
                sx={{ alignSelf: 'center', fontWeight: 600 }}
              >
                Remover
              </Button>
            )}
          </Stack>
        </DialogActions>
      </Dialog>

      {/* Lightbox fullscreen para ampliação de fotos dos produtos */}
      <Lightbox
        index={lightbox.selected}
        slides={lightboxSlides}
        open={lightbox.open}
        close={lightbox.onClose}
        disableThumbnails
        disableSlideshow
        disableVideo
        disableTotal
      />

      {/* 6. Perfil da Loja Drawer (Mais Informações - Padrão Anota AI) */}
      <Drawer
        anchor="right"
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        PaperProps={{
          sx: {
            width: '100%',
            maxWidth: 480,
            bgcolor: 'background.default',
          },
        }}
      >
        <Box sx={{ p: 2.5, overflowY: 'auto', height: '100%' }}>
          {/* Header com voltar */}
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2.5 }}>
            <IconButton onClick={() => setProfileOpen(false)} sx={{ ml: -1 }}>
              <Iconify icon="eva:arrow-back-fill" />
            </IconButton>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              Perfil da loja
            </Typography>
          </Stack>

          {/* Card com Logo e Nome */}
          <Card sx={{ p: 2.5, mb: 2.5, textAlign: 'center' }}>
            <Avatar
              src={store.logoUrl}
              sx={{
                width: 72,
                height: 72,
                mx: 'auto',
                mb: 1.5,
                bgcolor: 'primary.lighter',
                color: 'primary.darker',
                fontSize: 28,
                fontWeight: 700,
              }}
            >
              {store.storeName.charAt(0).toUpperCase()}
            </Avatar>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {store.storeName}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {store.minOrderAmount && store.minOrderAmount > 0
                ? `Pedido mín. ${fCurrency(store.minOrderAmount)}`
                : 'Sem pedido mínimo'}
            </Typography>
          </Card>

          {/* Horário de Atendimento */}
          <Card sx={{ p: 2.5, mb: 2.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
              Horário de atendimento
            </Typography>

            <Box
              sx={{
                p: 1.5,
                borderRadius: 1,
                bgcolor: storeStatus.isOpen ? 'success.lighter' : 'warning.lighter',
                color: storeStatus.isOpen ? 'success.darker' : 'warning.darker',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 1,
                mb: 2,
              }}
            >
              <Box
                sx={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  bgcolor: storeStatus.isOpen ? 'success.main' : 'warning.main',
                }}
              />
              {storeStatus.text}
            </Box>

            <Stack spacing={1} divider={<Divider sx={{ borderStyle: 'dashed' }} />}>
              {[
                'Domingo',
                'Segunda-feira',
                'Terça-feira',
                'Quarta-feira',
                'Quinta-feira',
                'Sexta-feira',
                'Sábado',
              ].map((dayName, idx) => {
                const todayIdx = new Date().getDay();
                const isToday = idx === todayIdx;
                const h = store.openingHours?.find((item) => Number(item.day) === idx);
                const isClosed = !h || h.closed;
                const hoursText = isClosed ? 'Fechado' : `${h.open} às ${h.close}`;

                return (
                  <Stack
                    key={dayName}
                    direction="row"
                    justifyContent="space-between"
                    alignItems="center"
                    sx={{
                      py: 0.5,
                      typography: 'body2',
                      fontWeight: isToday ? 700 : 400,
                      color: isToday ? 'primary.main' : 'text.primary',
                    }}
                  >
                    <Box>
                      {dayName} {isToday && '(Hoje)'}
                    </Box>
                    <Box sx={{ color: isClosed ? 'text.disabled' : undefined }}>{hoursText}</Box>
                  </Stack>
                );
              })}
            </Stack>
          </Card>

          {/* Formas de Pagamento */}
          <Card sx={{ p: 2.5, mb: 2.5 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
              Formas de pagamento
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
              Pagamento na entrega ou retirada
            </Typography>
            <Stack spacing={1}>
              {store.paymentMethodsOnDelivery.map((method) => {
                const cfg = PAYMENT_METHOD_CONFIG[method] || PAYMENT_METHOD_CONFIG.cash;
                return (
                  <Stack
                    key={method}
                    direction="row"
                    spacing={1.5}
                    alignItems="center"
                    sx={{ p: 1, borderRadius: 1, bgcolor: 'background.neutral' }}
                  >
                    <Avatar
                      sx={{
                        width: 36,
                        height: 36,
                        bgcolor: alpha(cfg.color, 0.12),
                        color: cfg.color,
                      }}
                    >
                      <PaymentMethodIcon method={method} size={22} />
                    </Avatar>
                    <Box sx={{ flex: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                          {cfg.label}
                        </Typography>
                        <PaymentBrandLogos method={method} size={18} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {cfg.desc}
                      </Typography>
                    </Box>
                  </Stack>
                );
              })}
            </Stack>
          </Card>

          {/* Endereço */}
          {store.address && (store.address.street || store.address.city) && (
            <Card sx={{ p: 2.5 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
                Endereço
              </Typography>
              <Typography variant="body2" sx={{ mb: 1.5, color: 'text.secondary' }}>
                {[
                  store.address.street &&
                    `${store.address.street}${store.address.number ? `, ${store.address.number}` : ''}`,
                  store.address.complement,
                  store.address.neighborhood,
                  [store.address.city, store.address.state].filter(Boolean).join(' - '),
                  store.address.zipCode && `CEP: ${formatCep(store.address.zipCode)}`,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </Typography>
              <Button
                variant="outlined"
                color="inherit"
                size="small"
                startIcon={<Iconify icon="solar:map-point-bold" />}
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  [
                    store.address.street,
                    store.address.number,
                    store.address.city,
                    store.address.state,
                  ]
                    .filter(Boolean)
                    .join(', ')
                )}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Ver no Google Maps
              </Button>
            </Card>
          )}
        </Box>
      </Drawer>

      {/* 7. Menu de Compartilhamento (WhatsApp com descrição da empresa + Copiar) */}
      <CustomPopover
        open={sharePopover.open}
        anchorEl={sharePopover.anchorEl}
        onClose={sharePopover.onClose}
        slotProps={{ arrow: { placement: 'top-right' } }}
      >
        <MenuList>
          {sharePayload && (
            <MenuItem
              component="a"
              href={sharePayload.whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={sharePopover.onClose}
            >
              <Iconify icon="ic:baseline-whatsapp" sx={{ color: '#25D366' }} />
              Compartilhar no WhatsApp
            </MenuItem>
          )}

          <MenuItem onClick={handleCopyShareText}>
            <Iconify icon="solar:document-text-bold" sx={{ color: 'primary.main' }} />
            Copiar link com descrição
          </MenuItem>

          <MenuItem onClick={handleCopyLinkOnly}>
            <Iconify icon="solar:copy-bold" sx={{ color: 'text.secondary' }} />
            Copiar apenas o link
          </MenuItem>

          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <MenuItem onClick={handleNativeShare}>
              <Iconify icon="solar:share-bold" sx={{ color: 'info.main' }} />
              Mais opções...
            </MenuItem>
          )}
        </MenuList>
      </CustomPopover>

      {!isTableMode && (
        <PublicCustomerAccountDrawer
          open={accountDrawerOpen}
          slug={slug}
          storeName={store.storeName}
          loyalty={store.loyalty}
          customer={verifiedCustomer}
          onClose={() => setAccountDrawerOpen(false)}
          onOpenMyOrders={() => navigate(paths.publicStore.orders(slug))}
          onCustomerUpdated={(next) => setVerifiedCustomer(next)}
          onSignedOut={() => setVerifiedCustomer(null)}
        />
      )}
    </Box>
  );
}
