import type {
  PublicStorefront,
  TableAttentionResult,
  PublicTableSessionStatus,
} from 'src/api/firestore/online-orders';

import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useState, useEffect } from 'react';

import Box from '@mui/material/Box';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import Avatar from '@mui/material/Avatar';
import Drawer from '@mui/material/Drawer';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Checkbox from '@mui/material/Checkbox';
import TextField from '@mui/material/TextField';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import InputAdornment from '@mui/material/InputAdornment';
import FormControlLabel from '@mui/material/FormControlLabel';
import CircularProgress from '@mui/material/CircularProgress';

import { fTime } from 'src/utils/format-time';
import { fCurrency } from 'src/utils/format-number';
import { buildPixBrCode } from 'src/utils/pix-brcode';
import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { varAlpha } from 'src/theme/styles';
import { requestTableAttentionCf } from 'src/api/firestore/online-orders';

import { Label } from 'src/components/label';
import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';
import { Scrollbar } from 'src/components/scrollbar';

import { PublicWaiterTriggerButton } from './public-waiter-action-sheet';
import { getFulfillmentLabel, OrderProgressStepper } from './order-progress-stepper';

// ----------------------------------------------------------------------

const IS_IPHONE =
  typeof navigator !== 'undefined' && /iPhone/i.test(navigator.userAgent || '');

type DrawerStep = 'summary' | 'split' | 'method' | 'confirmed';
type SplitMode = 'full' | 'items' | 'people' | 'custom';
type TablePayMethod = 'pix' | 'waiter_machine';

type FlatBillItem = {
  key: string;
  orderCode: string;
  productName: string;
  qty: number;
  lineTotal: number;
};

type Props = {
  open: boolean;
  slug: string;
  tableCode: string;
  store?: PublicStorefront | null;
  tableStatus: PublicTableSessionStatus | null;
  fallbackTableNumber: string;
  customerPhone?: string;
  refreshing?: boolean;
  onRefresh: () => void;
  onAlertCreated?: (alert: TableAttentionResult) => void;
  onOpenWaiterSheet?: () => void;
  onClose: () => void;
};

function round2(n: number): number {
  return Math.round(Number(n || 0) * 100) / 100;
}

function StepDots({ activeIndex }: { activeIndex: 0 | 1 | 2 }) {
  return (
    <Stack direction="row" spacing={1} justifyContent="center" alignItems="center" sx={{ mb: 1.5 }}>
      {[0, 1, 2].map((idx) => (
        <Box
          key={idx}
          sx={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            bgcolor: idx <= activeIndex ? 'primary.main' : 'action.disabledBackground',
            transition: 'background-color 0.2s ease',
          }}
        />
      ))}
    </Stack>
  );
}

export function PublicTableTrackerDrawer({
  open,
  slug,
  tableCode,
  store,
  tableStatus,
  fallbackTableNumber,
  customerPhone,
  refreshing,
  onRefresh,
  onAlertCreated,
  onOpenWaiterSheet,
  onClose,
}: Props) {
  const tableNumber = tableStatus?.table?.number || fallbackTableNumber;
  const tableArea = tableStatus?.table?.area;
  const session = tableStatus?.session ?? null;
  const orders = useMemo(() => tableStatus?.orders ?? [], [tableStatus?.orders]);

  const [step, setStep] = useState<DrawerStep>('summary');
  const [splitMode, setSplitMode] = useState<SplitMode>('full');
  const [selectedItemKeys, setSelectedItemKeys] = useState<Record<string, boolean>>({});
  const [peopleCount, setPeopleCount] = useState<number>(2);
  const [customAmountStr, setCustomAmountStr] = useState<string>('');
  const [includeServiceFee, setIncludeServiceFee] = useState<boolean>(true);
  const [payMethod, setPayMethod] = useState<TablePayMethod>('waiter_machine');
  const [callingWaiter, setCallingWaiter] = useState<boolean>(false);
  const [submittingPay, setSubmittingPay] = useState<boolean>(false);
  const [confirmedAt, setConfirmedAt] = useState<string>('');
  const [confirmedAmount, setConfirmedAmount] = useState<number>(0);
  const [pixCopied, setPixCopied] = useState<boolean>(false);

  const hasOnlinePix = Boolean(store?.acceptOnlinePix && store?.pixKey);

  useEffect(() => {
    if (!open) {
      setStep('summary');
      setSplitMode('full');
      setSelectedItemKeys({});
      setPeopleCount(2);
      setCustomAmountStr('');
      setIncludeServiceFee(true);
      setPayMethod(hasOnlinePix ? 'pix' : 'waiter_machine');
      setPixCopied(false);
    }
  }, [open, hasOnlinePix]);

  const flatItems = useMemo<FlatBillItem[]>(() => {
    const list: FlatBillItem[] = [];
    orders.forEach((order) => {
      (order.items || []).forEach((item, idx) => {
        list.push({
          key: `${order.id}:${idx}`,
          orderCode: order.code,
          productName: item.productName,
          qty: Number(item.qty || 1),
          lineTotal: Number(item.lineTotal || 0),
        });
      });
    });
    return list;
  }, [orders]);

  const subtotal = useMemo(() => {
    if (session && session.total > 0) return round2(session.total);
    return round2(orders.reduce((acc, o) => acc + Number(o.total || 0), 0));
  }, [session, orders]);

  const fullServiceFee = round2(subtotal * 0.1);
  const fullTotalWithFee = round2(subtotal + fullServiceFee);

  // Base value before optional service fee according to chosen splitMode
  const selectedSubtotal = useMemo(() => {
    if (splitMode === 'full') return subtotal;
    if (splitMode === 'items') {
      return round2(
        flatItems.reduce(
          (acc, it) => (selectedItemKeys[it.key] ? acc + it.lineTotal : acc),
          0
        )
      );
    }
    if (splitMode === 'people') {
      return round2(subtotal / Math.max(2, peopleCount));
    }
    const parsed = Number(String(customAmountStr).replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return round2(Math.min(parsed, fullTotalWithFee));
  }, [splitMode, subtotal, flatItems, selectedItemKeys, peopleCount, customAmountStr, fullTotalWithFee]);

  const proportionalServiceFee = useMemo(() => {
    if (splitMode === 'custom') return 0;
    return round2(selectedSubtotal * 0.1);
  }, [splitMode, selectedSubtotal]);

  const finalPayAmount = useMemo(() => {
    if (splitMode === 'custom') return selectedSubtotal;
    return round2(selectedSubtotal + (includeServiceFee ? proportionalServiceFee : 0));
  }, [splitMode, selectedSubtotal, includeServiceFee, proportionalServiceFee]);

  const pixBrCode = useMemo(() => {
    if (step !== 'confirmed' || payMethod !== 'pix' || !store?.pixKey || confirmedAmount <= 0) {
      return '';
    }
    try {
      return buildPixBrCode({
        pixKey: store.pixKey,
        merchantName: store.pixMerchantName || store.storeName || 'LOJA',
        merchantCity: store.pixMerchantCity || 'BRASIL',
        amount: confirmedAmount,
        txid: `MESA${tableNumber}`.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'MESA',
      });
    } catch {
      return '';
    }
  }, [step, payMethod, store, confirmedAmount, tableNumber]);

  const handleCallWaiterQuick = async () => {
    setCallingWaiter(true);
    try {
      const alert = await requestTableAttentionCf({
        slug,
        tableCode,
        attentionType: 'waiter_call',
        customerName: session?.customerName,
        customerPhone: session?.customerPhone || customerPhone,
      });
      onAlertCreated?.(alert);
      toast.success('Garçom chamado! Ele já está indo até a sua mesa.');
    } catch (error) {
      toast.error(getFirebaseErrorMessage(error, 'Não foi possível chamar o garçom.'));
    } finally {
      setCallingWaiter(false);
    }
  };

  const handleConfirmPaymentStep = async () => {
    if (finalPayAmount <= 0) {
      toast.warning('Selecione ou informe um valor maior que zero.');
      return;
    }
    setSubmittingPay(true);
    try {
      const alert = await requestTableAttentionCf({
        slug,
        tableCode,
        attentionType: payMethod === 'pix' ? 'bill_payment_online' : 'bill_payment_table',
        customerName: session?.customerName,
        customerPhone: session?.customerPhone || customerPhone,
        amount: finalPayAmount,
        paymentMethod: payMethod,
        splitMode,
        includeServiceFee,
      });
      onAlertCreated?.(alert);
      setConfirmedAt(alert.createdAt || new Date().toISOString());
      setConfirmedAmount(finalPayAmount);
      setStep('confirmed');
    } catch (error) {
      toast.error(getFirebaseErrorMessage(error, 'Não foi possível solicitar o fechamento.'));
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleCopyPix = () => {
    const text = pixBrCode || store?.pixKey || '';
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
    setPixCopied(true);
    toast.success('Código PIX copiado!');
    window.setTimeout(() => setPixCopied(false), 3000);
  };

  const bottomSafePb = {
    xs: IS_IPHONE
      ? 'max(8px, calc(env(safe-area-inset-bottom) + 0px))'
      : 'calc(16px + env(safe-area-inset-bottom))',
    sm: 2.5,
  };

  const mesaPillLabel = tableArea ? `Mesa ${tableNumber} · ${tableArea}` : `Mesa ${tableNumber}`;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      anchor="right"
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 440 },
          height: '100dvh',
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      {/* ===================== STEP 0: CONTA DA MESA ===================== */}
      {step === 'summary' && (
        <>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            spacing={1}
            sx={{
              px: 2,
              py: 1.5,
              borderBottom: (t) => `1px solid ${t.vars.palette.divider}`,
            }}
          >
            <Stack direction="row" spacing={1.25} alignItems="center" sx={{ minWidth: 0 }}>
              <Avatar
                src={store?.logoUrl}
                alt={store?.storeName}
                sx={{
                  width: 38,
                  height: 38,
                  bgcolor: 'text.primary',
                  color: 'background.paper',
                  fontWeight: 800,
                }}
              >
                {(store?.storeName || 'M').slice(0, 1).toUpperCase()}
              </Avatar>
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle2" noWrap sx={{ fontWeight: 800 }}>
                  {store?.storeName || 'Atendimento de Mesa'}
                </Typography>
                <Label
                  variant="soft"
                  color="success"
                  startIcon={<Iconify icon="solar:qr-code-bold" width={13} />}
                  sx={{ height: 22, fontSize: 11 }}
                >
                  {mesaPillLabel}
                </Label>
              </Box>
            </Stack>

            <Stack direction="row" spacing={0.75} alignItems="center">
              <PublicWaiterTriggerButton
                activeAlert={tableStatus?.table?.pendingAlert ?? null}
                disabled={callingWaiter}
                onClick={onOpenWaiterSheet ?? handleCallWaiterQuick}
              />
              <IconButton onClick={onRefresh} disabled={refreshing} size="small" title="Atualizar">
                {refreshing ? (
                  <CircularProgress size={16} />
                ) : (
                  <Iconify icon="solar:refresh-bold" width={18} />
                )}
              </IconButton>
              <IconButton onClick={onClose} size="small" aria-label="Fechar">
                <Iconify icon="mingcute:close-line" width={20} />
              </IconButton>
            </Stack>
          </Stack>

          <Scrollbar fillContent sx={{ flex: '1 1 auto' }}>
            <Stack spacing={2} sx={{ p: 2.5 }}>
              <Stack direction="row" alignItems="center" justifyContent="space-between">
                <Typography variant="h5" sx={{ fontWeight: 800 }}>
                  Conta da mesa
                </Typography>
                <Label variant="soft" color={session ? 'warning' : 'success'}>
                  {session ? 'Aberta' : 'Livre'}
                </Label>
              </Stack>

              {orders.length === 0 ? (
                <Box
                  sx={{
                    py: 5,
                    px: 2,
                    textAlign: 'center',
                    borderRadius: 2,
                    bgcolor: 'background.neutral',
                  }}
                >
                  <Iconify
                    icon="solar:plate-bold-duotone"
                    width={48}
                    sx={{ color: 'text.disabled', mb: 1 }}
                  />
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    Nenhum pedido na sua comanda ainda
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                    Escolha os itens no cardápio e toque em Enviar Pedido para abrir a conta.
                  </Typography>
                </Box>
              ) : (
                <>
                  <Stack spacing={2}>
                    {orders.map((order, idx) => (
                      <Box
                        key={order.id}
                        sx={{
                          pb: 2,
                          borderBottom: (t) => `1px solid ${t.vars.palette.divider}`,
                        }}
                      >
                        <Stack
                          direction="row"
                          justifyContent="space-between"
                          alignItems="center"
                          sx={{ mb: 1 }}
                        >
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700 }}>
                              Pedido {orders.length - idx}
                            </Typography>
                            <Label
                              variant="soft"
                              color={getFulfillmentLabel(order.fulfillmentStatus, 'table').color}
                              sx={{ height: 20, fontSize: 11 }}
                            >
                              {getFulfillmentLabel(order.fulfillmentStatus, 'table').label}
                            </Label>
                          </Stack>
                          <Typography variant="caption" color="text.secondary">
                            {order.createdAt ? fTime(order.createdAt) : ''}
                          </Typography>
                        </Stack>

                        <Stack spacing={1}>
                          {(order.items || []).map((item, itemIdx) => (
                            <Box key={`${order.id}-${itemIdx}`}>
                              <Stack
                                direction="row"
                                justifyContent="space-between"
                                alignItems="flex-start"
                                spacing={1.5}
                              >
                                <Typography variant="body1" sx={{ fontWeight: 600 }}>
                                  <Box component="span" sx={{ color: 'text.secondary', mr: 0.75 }}>
                                    {item.qty}×
                                  </Box>
                                  {item.productName}
                                </Typography>
                                <Typography
                                  variant="body1"
                                  sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                                >
                                  {fCurrency(item.lineTotal)}
                                </Typography>
                              </Stack>

                              {item.complements && item.complements.length > 0 && (
                                <Stack spacing={0.25} sx={{ mt: 0.25 }}>
                                  {item.complements.map((c, cIdx) => (
                                    <Typography
                                      key={`${order.id}-${itemIdx}-c-${cIdx}`}
                                      variant="caption"
                                      color="text.secondary"
                                    >
                                      + {c.qty > 1 ? `${c.qty}x ` : ''}
                                      {c.optionName}
                                    </Typography>
                                  ))}
                                </Stack>
                              )}
                            </Box>
                          ))}
                        </Stack>

                        <Box sx={{ mt: 1.5 }}>
                          <OrderProgressStepper
                            status={order.fulfillmentStatus}
                            deliveryType="table"
                            compact
                          />
                        </Box>
                      </Box>
                    ))}
                  </Stack>

                  {/* Totais */}
                  <Stack spacing={1} sx={{ pt: 0.5 }}>
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="text.secondary">
                        Subtotal
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {fCurrency(subtotal)}
                      </Typography>
                    </Stack>
                    <Stack direction="row" justifyContent="space-between">
                      <Typography variant="body2" color="text.secondary">
                        Taxa de serviço (10%)
                      </Typography>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {fCurrency(fullServiceFee)}
                      </Typography>
                    </Stack>
                    <Divider />
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                        Total
                      </Typography>
                      <Typography variant="h6" sx={{ fontWeight: 900 }}>
                        {fCurrency(fullTotalWithFee)}
                      </Typography>
                    </Stack>
                  </Stack>
                </>
              )}
            </Stack>
          </Scrollbar>

          {subtotal > 0 && (
            <Box
              sx={{
                px: 2.5,
                pt: 1.75,
                pb: bottomSafePb,
                borderTop: (t) => `1px solid ${t.vars.palette.divider}`,
                bgcolor: 'background.paper',
              }}
            >

              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                sx={{ mb: 1.5 }}
              >
                <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
                  Falta pagar
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 900 }}>
                  {fCurrency(fullTotalWithFee)}
                </Typography>
              </Stack>

              <Button
                fullWidth
                size="large"
                variant="contained"
                color="primary"
                onClick={() => setStep('split')}
                endIcon={<Iconify icon="eva:arrow-ios-forward-fill" width={18} />}
                sx={{ py: 1.4, fontWeight: 800, borderRadius: 1.5 }}
              >
                Escolher como pagar
              </Button>
            </Box>
          )}
        </>
      )}

      {/* ===================== STEP 1: O QUE VOCÊ VAI PAGAR ===================== */}
      {step === 'split' && (
        <>
          <Stack
            direction="row"
            alignItems="center"
            sx={{
              px: 1.5,
              py: 1.5,
              borderBottom: (t) => `1px solid ${t.vars.palette.divider}`,
            }}
          >
            <IconButton onClick={() => setStep('summary')} aria-label="Voltar">
              <Iconify icon="eva:arrow-back-fill" width={22} />
            </IconButton>
            <Typography
              variant="subtitle1"
              sx={{ flex: 1, textAlign: 'center', fontWeight: 800, pr: 5 }}
            >
              O que você vai pagar
            </Typography>
          </Stack>

          <Scrollbar fillContent sx={{ flex: '1 1 auto' }}>
            <Stack spacing={1.5} sx={{ p: 2.5 }}>
              {/* 1. A conta toda */}
              <Box
                onClick={() => setSplitMode('full')}
                sx={{
                  p: 2,
                  borderRadius: 1.75,
                  cursor: 'pointer',
                  border: (t) =>
                    splitMode === 'full'
                      ? `2px solid ${t.vars.palette.primary.main}`
                      : `1px solid ${t.vars.palette.divider}`,
                  bgcolor: (t) =>
                    splitMode === 'full'
                      ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                      : 'background.paper',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Iconify icon="solar:wad-of-money-linear" width={24} color="text.secondary" />
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      A conta toda
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Fecha a mesa
                    </Typography>
                  </Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                    {fCurrency(fullTotalWithFee)}
                  </Typography>
                  <Radio checked={splitMode === 'full'} sx={{ p: 0.25 }} />
                </Stack>
              </Box>

              {/* 2. Escolher itens */}
              <Box
                onClick={() => setSplitMode('items')}
                sx={{
                  p: 2,
                  borderRadius: 1.75,
                  cursor: 'pointer',
                  border: (t) =>
                    splitMode === 'items'
                      ? `2px solid ${t.vars.palette.primary.main}`
                      : `1px solid ${t.vars.palette.divider}`,
                  bgcolor: (t) =>
                    splitMode === 'items'
                      ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                      : 'background.paper',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Iconify icon="solar:checklist-minimalistic-linear" width={24} color="text.secondary" />
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      Escolher itens
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Marque o que é seu, ou cubra alguém
                    </Typography>
                  </Box>
                  <Iconify icon="eva:arrow-ios-forward-fill" width={18} color="text.disabled" />
                </Stack>

                {splitMode === 'items' && (
                  <Stack
                    spacing={0.75}
                    sx={{ mt: 1.5, pt: 1.5, borderTop: (t) => `1px dashed ${t.vars.palette.divider}` }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {flatItems.map((it) => {
                      const checked = Boolean(selectedItemKeys[it.key]);
                      return (
                        <Box
                          key={it.key}
                          onClick={() =>
                            setSelectedItemKeys((prev) => ({ ...prev, [it.key]: !prev[it.key] }))
                          }
                          sx={{
                            px: 1,
                            py: 0.75,
                            borderRadius: 1,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            bgcolor: checked ? 'action.selected' : 'background.neutral',
                          }}
                        >
                          <Stack direction="row" alignItems="center" spacing={0.75} sx={{ minWidth: 0 }}>
                            <Checkbox size="small" checked={checked} sx={{ p: 0.25 }} />
                            <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
                              {it.qty}x {it.productName}
                            </Typography>
                          </Stack>
                          <Typography variant="body2" sx={{ fontWeight: 700, ml: 1 }}>
                            {fCurrency(it.lineTotal)}
                          </Typography>
                        </Box>
                      );
                    })}
                  </Stack>
                )}
              </Box>

              {/* 3. Dividir por pessoa */}
              <Box
                onClick={() => setSplitMode('people')}
                sx={{
                  p: 2,
                  borderRadius: 1.75,
                  cursor: 'pointer',
                  border: (t) =>
                    splitMode === 'people'
                      ? `2px solid ${t.vars.palette.primary.main}`
                      : `1px solid ${t.vars.palette.divider}`,
                  bgcolor: (t) =>
                    splitMode === 'people'
                      ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                      : 'background.paper',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Iconify icon="solar:users-group-rounded-linear" width={24} color="text.secondary" />
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      Dividir por pessoa
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      O que falta em partes iguais
                    </Typography>
                  </Box>
                  <Iconify icon="eva:arrow-ios-forward-fill" width={18} color="text.disabled" />
                </Stack>

                {splitMode === 'people' && (
                  <Stack
                    direction="row"
                    alignItems="center"
                    justifyContent="space-between"
                    sx={{ mt: 1.5, pt: 1.5, borderTop: (t) => `1px dashed ${t.vars.palette.divider}` }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <IconButton
                        size="small"
                        onClick={() => setPeopleCount((p) => Math.max(2, p - 1))}
                        sx={{ border: (t) => `1px solid ${t.vars.palette.divider}` }}
                      >
                        <Iconify icon="mingcute:minimize-line" width={16} />
                      </IconButton>
                      <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                        {peopleCount} pessoas
                      </Typography>
                      <IconButton
                        size="small"
                        onClick={() => setPeopleCount((p) => Math.min(20, p + 1))}
                        sx={{ border: (t) => `1px solid ${t.vars.palette.divider}` }}
                      >
                        <Iconify icon="mingcute:add-line" width={16} />
                      </IconButton>
                    </Stack>
                    <Typography variant="subtitle1" color="primary.main" sx={{ fontWeight: 800 }}>
                      {fCurrency(round2(fullTotalWithFee / peopleCount))} / pessoa
                    </Typography>
                  </Stack>
                )}
              </Box>

              {/* 4. Um valor */}
              <Box
                onClick={() => setSplitMode('custom')}
                sx={{
                  p: 2,
                  borderRadius: 1.75,
                  cursor: 'pointer',
                  border: (t) =>
                    splitMode === 'custom'
                      ? `2px solid ${t.vars.palette.primary.main}`
                      : `1px solid ${t.vars.palette.divider}`,
                  bgcolor: (t) =>
                    splitMode === 'custom'
                      ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                      : 'background.paper',
                }}
              >
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Iconify icon="solar:pen-new-square-linear" width={24} color="text.secondary" />
                  <Box sx={{ flex: 1 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                      Um valor
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Você digita quanto
                    </Typography>
                  </Box>
                  <Iconify icon="eva:arrow-ios-forward-fill" width={18} color="text.disabled" />
                </Stack>

                {splitMode === 'custom' && (
                  <Box
                    sx={{ mt: 1.5, pt: 1.5, borderTop: (t) => `1px dashed ${t.vars.palette.divider}` }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <TextField
                      fullWidth
                      type="number"
                      label="Quanto você quer pagar?"
                      placeholder="0,00"
                      value={customAmountStr}
                      onChange={(e) => setCustomAmountStr(e.target.value)}
                      inputProps={{ min: 1, max: fullTotalWithFee, step: '0.01', inputMode: 'decimal' }}
                      InputProps={{
                        startAdornment: <InputAdornment position="start">R$</InputAdornment>,
                      }}
                    />
                  </Box>
                )}
              </Box>
            </Stack>
          </Scrollbar>

          <Box
            sx={{
              px: 2.5,
              pt: 1.75,
              pb: bottomSafePb,
              borderTop: (t) => `1px solid ${t.vars.palette.divider}`,
              bgcolor: 'background.paper',
            }}
          >
            <Stack spacing={0.5} sx={{ mb: 1.5 }}>
              <Stack direction="row" justifyContent="space-between">
                <Typography variant="caption" color="text.secondary">
                  Total da mesa
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>
                  {fCurrency(fullTotalWithFee)}
                </Typography>
              </Stack>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                  {splitMode === 'full' ? 'Falta pagar' : 'Sua parte'}
                </Typography>
                <Typography variant="h6" sx={{ fontWeight: 900 }}>
                  {fCurrency(finalPayAmount)}
                </Typography>
              </Stack>
            </Stack>

            <StepDots activeIndex={0} />

            <Button
              fullWidth
              size="large"
              variant="contained"
              color="primary"
              disabled={finalPayAmount <= 0}
              onClick={() => setStep('method')}
              sx={{ py: 1.4, fontWeight: 800, borderRadius: 1.5 }}
            >
              Continuar
            </Button>
          </Box>
        </>
      )}

      {/* ===================== STEP 2: COMO PAGAR ===================== */}
      {step === 'method' && (
        <>
          <Stack
            direction="row"
            alignItems="center"
            sx={{
              px: 1.5,
              py: 1.5,
              borderBottom: (t) => `1px solid ${t.vars.palette.divider}`,
            }}
          >
            <IconButton onClick={() => setStep('split')} aria-label="Voltar">
              <Iconify icon="eva:arrow-back-fill" width={22} />
            </IconButton>
            <Typography
              variant="subtitle1"
              sx={{ flex: 1, textAlign: 'center', fontWeight: 800, pr: 5 }}
            >
              Como pagar
            </Typography>
          </Stack>

          <Scrollbar fillContent sx={{ flex: '1 1 auto' }}>
            <Stack spacing={2.5} sx={{ p: 2.5 }}>
              {hasOnlinePix && (
                <Stack spacing={1.25}>
                  <Stack direction="row" spacing={0.75} alignItems="center">
                    <Iconify icon="solar:smartphone-linear" width={18} color="primary.main" />
                    <Typography variant="subtitle2" color="primary.main" sx={{ fontWeight: 800 }}>
                      Pagar online
                    </Typography>
                  </Stack>

                  <Box
                    onClick={() => setPayMethod('pix')}
                    sx={{
                      p: 2,
                      borderRadius: 1.75,
                      cursor: 'pointer',
                      border: (t) =>
                        payMethod === 'pix'
                          ? `2px solid ${t.vars.palette.primary.main}`
                          : `1px solid ${t.vars.palette.divider}`,
                      bgcolor: (t) =>
                        payMethod === 'pix'
                          ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                          : 'background.paper',
                    }}
                  >
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                      <Iconify icon="ic:baseline-pix" width={24} color="primary.main" />
                      <Box sx={{ flex: 1 }}>
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                          Pix
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          QR Code ou Copia e Cola na hora
                        </Typography>
                      </Box>
                      <Radio checked={payMethod === 'pix'} sx={{ p: 0.25 }} />
                    </Stack>
                  </Box>
                </Stack>
              )}

              <Stack spacing={1.25}>
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Iconify icon="solar:shop-linear" width={18} color="primary.main" />
                  <Typography variant="subtitle2" color="primary.main" sx={{ fontWeight: 800 }}>
                    Pagar na mesa
                  </Typography>
                </Stack>

                <Box
                  onClick={() => setPayMethod('waiter_machine')}
                  sx={{
                    p: 2,
                    borderRadius: 1.75,
                    cursor: 'pointer',
                    border: (t) =>
                      payMethod === 'waiter_machine'
                        ? `2px solid ${t.vars.palette.primary.main}`
                        : `1px solid ${t.vars.palette.divider}`,
                    bgcolor: (t) =>
                      payMethod === 'waiter_machine'
                        ? varAlpha(t.vars.palette.primary.mainChannel, 0.06)
                        : 'background.paper',
                  }}
                >
                  <Stack direction="row" alignItems="center" spacing={1.5}>
                    <Iconify icon="solar:bell-bing-linear" width={24} color="text.secondary" />
                    <Box sx={{ flex: 1 }}>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                        Chamar o garçom
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        Ele leva a maquininha até você
                      </Typography>
                    </Box>
                    <Radio checked={payMethod === 'waiter_machine'} sx={{ p: 0.25 }} />
                  </Stack>
                </Box>
              </Stack>

              {splitMode !== 'custom' && proportionalServiceFee > 0 && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={includeServiceFee}
                      onChange={(e) => setIncludeServiceFee(e.target.checked)}
                    />
                  }
                  label={
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      Pagar a taxa de serviço ({fCurrency(proportionalServiceFee)})
                    </Typography>
                  }
                />
              )}
            </Stack>
          </Scrollbar>

          <Box
            sx={{
              px: 2.5,
              pt: 1.75,
              pb: bottomSafePb,
              borderTop: (t) => `1px solid ${t.vars.palette.divider}`,
              bgcolor: 'background.paper',
            }}
          >
            <Stack
              direction="row"
              justifyContent="space-between"
              alignItems="center"
              sx={{ mb: 1.5 }}
            >
              <Typography variant="subtitle1" sx={{ fontWeight: 800 }}>
                Você vai pagar
              </Typography>
              <Typography variant="h6" sx={{ fontWeight: 900 }}>
                {fCurrency(finalPayAmount)}
              </Typography>
            </Stack>

            <StepDots activeIndex={1} />

            <LoadingButton
              fullWidth
              size="large"
              variant="contained"
              color="primary"
              loading={submittingPay}
              disabled={finalPayAmount <= 0}
              onClick={handleConfirmPaymentStep}
              sx={{ py: 1.4, fontWeight: 800, borderRadius: 1.5 }}
            >
              Continuar
            </LoadingButton>
          </Box>
        </>
      )}

      {/* ===================== STEP 3: CONFIRMAÇÃO ===================== */}
      {step === 'confirmed' && (
        <>
          <Stack
            direction="row"
            alignItems="center"
            sx={{
              px: 1.5,
              py: 1.5,
              borderBottom: (t) => `1px solid ${t.vars.palette.divider}`,
            }}
          >
            <IconButton onClick={() => setStep('summary')} aria-label="Voltar">
              <Iconify icon="eva:arrow-back-fill" width={22} />
            </IconButton>
            <Typography
              variant="subtitle1"
              sx={{ flex: 1, textAlign: 'center', fontWeight: 800, pr: 5 }}
            >
              {payMethod === 'pix' ? 'Pagamento via Pix' : 'Garçom chamado'}
            </Typography>
          </Stack>

          <Scrollbar fillContent sx={{ flex: '1 1 auto' }}>
            <Stack
              spacing={2.5}
              alignItems="center"
              sx={{ p: 3, pt: 5, textAlign: 'center' }}
            >
              <Box
                sx={{
                  width: 84,
                  height: 84,
                  borderRadius: '50%',
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: (t) =>
                    `0 0 0 10px ${varAlpha(t.vars.palette.primary.mainChannel, 0.16)}`,
                }}
              >
                <Iconify
                  icon={payMethod === 'pix' ? 'ic:baseline-pix' : 'solar:bell-bing-bold'}
                  width={40}
                />
              </Box>

              <Label
                variant="soft"
                color="success"
                startIcon={<Iconify icon="solar:qr-code-bold" width={14} />}
              >
                {mesaPillLabel}
              </Label>

              <Box>
                <Typography variant="h4" sx={{ fontWeight: 900 }}>
                  {payMethod === 'pix' ? 'Pague via Pix' : 'Garçom chamado!'}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75, maxWidth: 280 }}>
                  {payMethod === 'pix'
                    ? 'A equipe da mesa já foi avisada do seu pagamento online. Escaneie o QR Code ou copie o código abaixo.'
                    : 'Ele já está vindo até a sua mesa com a maquininha.'}
                </Typography>
              </Box>

              <Box
                sx={{
                  width: '100%',
                  p: 2.5,
                  borderRadius: 2,
                  bgcolor: 'background.neutral',
                  border: (t) => `1px solid ${t.vars.palette.divider}`,
                }}
              >
                <Typography
                  variant="overline"
                  color="text.secondary"
                  sx={{ fontWeight: 700, display: 'block' }}
                >
                  VALOR A PAGAR
                </Typography>
                <Typography variant="h4" sx={{ fontWeight: 900, mt: 0.25 }}>
                  {fCurrency(confirmedAmount)}
                </Typography>

                {payMethod === 'pix' && pixBrCode && (
                  <Stack spacing={2} alignItems="center" sx={{ mt: 2 }}>
                    <Box
                      sx={{
                        p: 1.5,
                        borderRadius: 1.5,
                        bgcolor: '#FFFFFF',
                        display: 'inline-flex',
                      }}
                    >
                      <QRCodeSVG value={pixBrCode} size={172} includeMargin={false} />
                    </Box>

                    <Button
                      fullWidth
                      variant="outlined"
                      color="primary"
                      onClick={handleCopyPix}
                      startIcon={
                        <Iconify
                          icon={pixCopied ? 'solar:check-read-bold' : 'solar:copy-bold'}
                          width={18}
                        />
                      }
                    >
                      {pixCopied ? 'Código PIX copiado!' : 'Copiar código PIX'}
                    </Button>
                  </Stack>
                )}
              </Box>

              {confirmedAt && (
                <Stack direction="row" spacing={0.75} alignItems="center" color="text.secondary">
                  <Iconify icon="solar:clock-circle-linear" width={16} />
                  <Typography variant="caption">
                    Chamado às {fTime(confirmedAt)}
                  </Typography>
                </Stack>
              )}
            </Stack>
          </Scrollbar>

          <Box
            sx={{
              px: 2.5,
              pt: 1.75,
              pb: bottomSafePb,
              borderTop: (t) => `1px solid ${t.vars.palette.divider}`,
              bgcolor: 'background.paper',
            }}
          >
            <StepDots activeIndex={2} />

            <Button
              fullWidth
              size="large"
              variant="contained"
              color="primary"
              onClick={() => setStep('summary')}
              sx={{ py: 1.4, fontWeight: 800, borderRadius: 1.5 }}
            >
              Voltar para a conta
            </Button>
          </Box>
        </>
      )}
    </Drawer>
  );
}
