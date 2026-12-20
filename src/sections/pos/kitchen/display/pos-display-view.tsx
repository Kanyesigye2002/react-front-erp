import type { Enterprise } from 'src/api/firestore/platform';
import type { OnlineOrder } from 'src/api/firestore/online-orders';

import { useSearchParams } from 'react-router-dom';
import { useRef, useMemo, useState, useEffect, useCallback } from 'react';

import Box from '@mui/material/Box';
import Menu from '@mui/material/Menu';
import Stack from '@mui/material/Stack';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import Tooltip from '@mui/material/Tooltip';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { listProducts } from 'src/api/firestore/products';
import { getEnterprise } from 'src/api/firestore/platform';
import {
  subscribeOnlineOrders,
  updateOnlineOrderStatusCf,
  updateOnlineOrderKitchenProgress,
} from 'src/api/firestore/online-orders';

import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

import { useAuthContext } from 'src/auth/hooks';

import { PickupDisplayBoard } from './pickup-display-board';
import { DeliveryDisplayBoard } from './delivery-display-board';
import { OrderTicketPrintDialog } from '../../order-ticket/order-ticket-print-dialog';
import { KitchenStationBoard, KitchenQueueOverflowHint } from './kitchen-station-board';
import {
  playNewOrderChime,
  unlockKitchenAudio,
  playOrderReadyChime,
  announcePickupReady,
  subscribeAudioUnlockState,
  attachAudioUnlockListeners,
} from '../kitchen-audio';
import {
  detectNewlyEnteredIds,
  filterOrdersForStation,
  filterPickupDisplayOrders,
  getEffectiveKitchenStations,
  filterDeliveryDisplayOrders,
  computeStationCompletionPlan,
} from '../kitchen-station-domain';

import type { AudioUnlockState } from '../kitchen-audio';
import type { PosDisplayMode } from '../kitchen-station-domain';

// ----------------------------------------------------------------------

type PosDisplayPrefs = {
  mode: PosDisplayMode;
  stationId: string;
  columns: 3 | 4 | 5;
  fontScale: number;
  soundEnabled: boolean;
  voiceEnabled: boolean;
  targetMinutes: number;
};

const DEFAULT_PREFS: PosDisplayPrefs = {
  mode: 'kitchen',
  stationId: 'default',
  columns: 3,
  fontScale: 1,
  soundEnabled: true,
  voiceEnabled: false,
  targetMinutes: 20,
};

function storageKey(enterpriseId: string): string {
  return `erp.posDisplay.prefs.v1.${enterpriseId}`;
}

function loadPrefs(enterpriseId?: string): PosDisplayPrefs {
  if (!enterpriseId || typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(storageKey(enterpriseId));
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<PosDisplayPrefs>;
    return {
      mode:
        parsed.mode === 'pickup' || parsed.mode === 'delivery' || parsed.mode === 'kitchen'
          ? parsed.mode
          : DEFAULT_PREFS.mode,
      stationId: typeof parsed.stationId === 'string' ? parsed.stationId : DEFAULT_PREFS.stationId,
      columns:
        parsed.columns === 3 || parsed.columns === 4 || parsed.columns === 5
          ? parsed.columns
          : DEFAULT_PREFS.columns,
      fontScale:
        typeof parsed.fontScale === 'number' && parsed.fontScale >= 0.8 && parsed.fontScale <= 1.4
          ? parsed.fontScale
          : DEFAULT_PREFS.fontScale,
      soundEnabled:
        typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : DEFAULT_PREFS.soundEnabled,
      voiceEnabled:
        typeof parsed.voiceEnabled === 'boolean' ? parsed.voiceEnabled : DEFAULT_PREFS.voiceEnabled,
      targetMinutes:
        typeof parsed.targetMinutes === 'number' && parsed.targetMinutes >= 5
          ? parsed.targetMinutes
          : DEFAULT_PREFS.targetMinutes,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function savePrefs(enterpriseId: string, prefs: PosDisplayPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(enterpriseId), JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

// ----------------------------------------------------------------------

export function PosDisplayView() {
  const { user } = useAuthContext();
  const enterpriseId = user?.enterpriseId as string | undefined;
  const [searchParams, setSearchParams] = useSearchParams();

  const [prefs, setPrefs] = useState<PosDisplayPrefs>(() => loadPrefs(enterpriseId));
  const [enterprise, setEnterprise] = useState<Enterprise | null>(null);
  const [orders, setOrders] = useState<OnlineOrder[]>([]);
  const [productCategoryById, setProductCategoryById] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [printOrder, setPrintOrder] = useState<OnlineOrder | null>(null);
  const [audioState, setAudioState] = useState<AudioUnlockState>('suspended');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [menuAnchorEl, setMenuAnchorEl] = useState<HTMLElement | null>(null);
  const [highlightedIds, setHighlightedIds] = useState<Set<string>>(() => new Set());

  const knownIdsRef = useRef<Set<string> | null>(null);
  const highlightTimersRef = useRef<Map<string, number>>(new Map());

  // Sync URL query params into prefs on initial mount / enterprise change
  useEffect(() => {
    if (!enterpriseId) return;
    const stored = loadPrefs(enterpriseId);
    const paramMode = searchParams.get('mode');
    const paramStation = searchParams.get('station');
    const resolvedMode: PosDisplayMode =
      paramMode === 'kitchen' || paramMode === 'pickup' || paramMode === 'delivery'
        ? paramMode
        : stored.mode;
    const next: PosDisplayPrefs = {
      ...stored,
      mode: resolvedMode,
      stationId: paramStation || stored.stationId,
    };
    setPrefs(next);
    savePrefs(enterpriseId, next);
  }, [enterpriseId, searchParams]);

  const updatePrefs = useCallback(
    (patch: Partial<PosDisplayPrefs>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        if (enterpriseId) savePrefs(enterpriseId, next);
        return next;
      });
    },
    [enterpriseId]
  );

  // Clock tick (1s)
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Audio unlock listeners & state subscription
  useEffect(() => {
    const detach = attachAudioUnlockListeners();
    const unsub = subscribeAudioUnlockState(setAudioState);
    return () => {
      detach();
      unsub();
    };
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Clear highlight timers on unmount
  useEffect(() => {
    const timers = highlightTimersRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // Load enterprise & products catalog once
  useEffect(() => {
    if (!enterpriseId) return;
    getEnterprise(enterpriseId)
      .then((ent) => setEnterprise(ent))
      .catch(() => {});

    listProducts(enterpriseId)
      .then((products) => {
        const map: Record<string, string> = {};
        products.forEach((p) => {
          if (p.id && p.category) map[p.id] = p.category;
        });
        setProductCategoryById(map);
      })
      .catch(() => {});
  }, [enterpriseId]);

  // Subscribe onlineOrders in real time
  useEffect(() => {
    if (!enterpriseId) return undefined;
    return subscribeOnlineOrders(enterpriseId, (list) => {
      setOrders(list);
    });
  }, [enterpriseId]);

  const stations = useMemo(
    () => getEffectiveKitchenStations(enterprise?.kitchenStations),
    [enterprise?.kitchenStations]
  );

  const activeStation = useMemo(
    () => stations.find((s) => s.id === prefs.stationId) || stations[0],
    [stations, prefs.stationId]
  );

  const nextStationName = useMemo(() => {
    if (!activeStation?.nextStationId) return null;
    return stations.find((s) => s.id === activeStation.nextStationId)?.name || null;
  }, [activeStation, stations]);

  const stationOrders = useMemo(
    () => filterOrdersForStation(orders, activeStation, stations, productCategoryById),
    [orders, activeStation, stations, productCategoryById]
  );

  const pickupData = useMemo(() => filterPickupDisplayOrders(orders), [orders]);
  const deliveryData = useMemo(() => filterDeliveryDisplayOrders(orders), [orders]);

  // Reset known IDs whenever switching mode or station to avoid false alerts
  useEffect(() => {
    knownIdsRef.current = null;
  }, [prefs.mode, activeStation?.id]);

  const triggerHighlight = useCallback((ids: string[]) => {
    if (ids.length === 0) return;
    setHighlightedIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });

    ids.forEach((id) => {
      const existingTimer = highlightTimersRef.current.get(id);
      if (existingTimer) window.clearTimeout(existingTimer);
      const timerId = window.setTimeout(() => {
        setHighlightedIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        highlightTimersRef.current.delete(id);
      }, 12000);
      highlightTimersRef.current.set(id, timerId);
    });
  }, []);

  // Sound & highlight alert detector
  useEffect(() => {
    const watchedList =
      prefs.mode === 'kitchen'
        ? stationOrders
        : prefs.mode === 'pickup'
          ? pickupData.ready
          : deliveryData.ready;

    const currentIds = watchedList.map((o) => o.id);
    const newlyEntered = detectNewlyEnteredIds(knownIdsRef.current, currentIds);
    knownIdsRef.current = new Set(currentIds);

    if (newlyEntered.length === 0) return;

    if (prefs.mode === 'kitchen') {
      if (prefs.soundEnabled) {
        playNewOrderChime().catch(() => {});
      }
      return;
    }

    triggerHighlight(newlyEntered);
    if (prefs.soundEnabled) {
      playOrderReadyChime().catch(() => {});
    }

    if (prefs.mode === 'pickup' && prefs.voiceEnabled) {
      const newestOrder = watchedList.find((o) => o.id === newlyEntered[0]);
      if (newestOrder) {
        announcePickupReady(newestOrder.code, newestOrder.customerName);
      }
    }
  }, [
    prefs.mode,
    prefs.soundEnabled,
    prefs.voiceEnabled,
    stationOrders,
    pickupData.ready,
    deliveryData.ready,
    triggerHighlight,
  ]);

  const handleSelectMode = (mode: PosDisplayMode, stationId?: string) => {
    setMenuAnchorEl(null);
    const nextStationId = stationId || activeStation.id;
    updatePrefs({ mode, stationId: nextStationId });
    const nextParams = new URLSearchParams();
    nextParams.set('mode', mode);
    if (mode === 'kitchen') nextParams.set('station', nextStationId);
    setSearchParams(nextParams, { replace: true });
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore browser fullscreen errors
    }
  };

  const handleTestSound = async () => {
    await unlockKitchenAudio();
    if (prefs.mode === 'kitchen') {
      await playNewOrderChime();
    } else {
      await playOrderReadyChime();
      if (prefs.mode === 'pickup' && prefs.voiceEnabled) {
        announcePickupReady('042', 'Maria');
      }
    }
  };

  const handleToggleItemCheck = useCallback(
    async (order: OnlineOrder, itemIndex: number) => {
      if (!enterpriseId) return;
      const key = String(itemIndex);
      const existing = order.kitchenStationProgress || {};
      const stProg = existing[activeStation.id] || { status: 'pending' as const };
      const currentKeys = new Set(stProg.checkedItemKeys || []);
      if (currentKeys.has(key)) {
        currentKeys.delete(key);
      } else {
        currentKeys.add(key);
      }

      const nextProgress = {
        ...existing,
        [activeStation.id]: {
          ...stProg,
          checkedItemKeys: Array.from(currentKeys),
        },
      };

      try {
        await updateOnlineOrderKitchenProgress(enterpriseId, order.id, nextProgress);
      } catch (error) {
        toast.error(getFirebaseErrorMessage(error, 'Não foi possível marcar o item.'));
      }
    },
    [enterpriseId, activeStation.id]
  );

  const handleConcludeOrder = useCallback(
    async (order: OnlineOrder) => {
      if (!enterpriseId) return;
      setUpdatingId(order.id);
      try {
        const plan = computeStationCompletionPlan(
          order,
          activeStation.id,
          stations,
          productCategoryById
        );

        await updateOnlineOrderKitchenProgress(enterpriseId, order.id, plan.nextProgress);

        if (plan.shouldMarkOrderReady) {
          await updateOnlineOrderStatusCf(enterpriseId, order.id, 'ready');
          toast.success(`Pedido #${order.code} marcado como PRONTO!`);
        } else if (plan.nextStationName) {
          toast.success(`Pedido #${order.code} enviado para ${plan.nextStationName}.`);
        } else {
          toast.success(`Etapa ${activeStation.name} concluída no pedido #${order.code}.`);
        }
      } catch (error) {
        toast.error(getFirebaseErrorMessage(error, 'Não foi possível concluir o pedido.'));
      } finally {
        setUpdatingId(null);
      }
    },
    [enterpriseId, activeStation, stations, productCategoryById]
  );

  const isDark = prefs.mode !== 'kitchen';
  const overflowCount = Math.max(0, stationOrders.length - prefs.columns);

  const currentMonitorLabel =
    prefs.mode === 'kitchen'
      ? activeStation.name
      : prefs.mode === 'pickup'
        ? 'Retirada'
        : 'Entregadores';

  return (
    <Box
      sx={{
        width: '100vw',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        bgcolor: isDark ? '#0F171E' : '#F3F4F6',
        color: isDark ? '#F8FAFC' : '#111827',
      }}
    >
      {/* Top Compact Bar (no sidebar, no ERP header) */}
      <Box
        sx={{
          height: 52,
          flexShrink: 0,
          px: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 1.5,
          bgcolor: isDark ? '#0B1218' : '#FFFFFF',
          borderBottom: isDark ? '1px solid #1E2C3A' : '1px solid #E5E7EB',
        }}
      >
        {/* Left: Monitor Dropdown + Enterprise Name */}
        <Stack direction="row" alignItems="center" spacing={1.5} sx={{ minWidth: 0 }}>
          <Button
            onClick={(e) => setMenuAnchorEl(e.currentTarget)}
            endIcon={<Iconify icon="eva:arrow-ios-downward-fill" width={16} />}
            sx={{
              px: 1.25,
              py: 0.5,
              fontWeight: 800,
              fontSize: '0.98rem',
              color: isDark ? '#F8FAFC' : '#111827',
              bgcolor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.05)',
              '&:hover': {
                bgcolor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.1)',
              },
            }}
          >
            {prefs.mode === 'kitchen' && (
              <Box
                component="span"
                sx={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  bgcolor: activeStation.color,
                  mr: 1,
                  display: 'inline-block',
                }}
              />
            )}
            {currentMonitorLabel}
          </Button>

          {enterprise?.name && (
            <Typography
              noWrap
              sx={{
                fontSize: '0.88rem',
                fontWeight: 600,
                color: isDark ? '#94A3B8' : '#6B7280',
                display: { xs: 'none', sm: 'block' },
              }}
            >
              {enterprise.name}
            </Typography>
          )}
        </Stack>

        {/* Right: Mode-specific controls + Audio + Fullscreen */}
        <Stack direction="row" alignItems="center" spacing={0.75}>
          {prefs.mode === 'kitchen' && (
            <>
              <Typography
                sx={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#4B5563',
                  mr: 0.5,
                  display: { xs: 'none', md: 'block' },
                }}
              >
                {stationOrders.length} na praça
              </Typography>
              <KitchenQueueOverflowHint count={overflowCount} />

              <Tooltip title={`Colunas (${prefs.columns})`}>
                <IconButton
                  size="small"
                  onClick={() => {
                    const nextCols = prefs.columns === 3 ? 4 : prefs.columns === 4 ? 5 : 3;
                    updatePrefs({ columns: nextCols });
                  }}
                  sx={{ border: '1px solid #E5E7EB', color: '#374151' }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: 800, px: 0.5 }}>
                    {prefs.columns}c
                  </Typography>
                </IconButton>
              </Tooltip>

              <Tooltip title="Diminuir fonte">
                <IconButton
                  size="small"
                  onClick={() =>
                    updatePrefs({ fontScale: Math.max(0.85, Number((prefs.fontScale - 0.1).toFixed(2))) })
                  }
                  sx={{ border: '1px solid #E5E7EB', color: '#374151' }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: 800 }}>A-</Typography>
                </IconButton>
              </Tooltip>

              <Tooltip title="Aumentar fonte">
                <IconButton
                  size="small"
                  onClick={() =>
                    updatePrefs({ fontScale: Math.min(1.35, Number((prefs.fontScale + 0.1).toFixed(2))) })
                  }
                  sx={{ border: '1px solid #E5E7EB', color: '#374151' }}
                >
                  <Typography sx={{ fontSize: 12, fontWeight: 800 }}>A+</Typography>
                </IconButton>
              </Tooltip>
            </>
          )}

          {prefs.mode === 'pickup' && (
            <Tooltip title={prefs.voiceEnabled ? 'Voz de chamada ativa' : 'Ativar chamada por voz'}>
              <IconButton
                size="small"
                onClick={() => updatePrefs({ voiceEnabled: !prefs.voiceEnabled })}
                sx={{
                  border: '1px solid #243240',
                  color: prefs.voiceEnabled ? '#38D399' : '#94A3B8',
                }}
              >
                <Iconify icon="solar:microphone-3-bold" width={18} />
              </IconButton>
            </Tooltip>
          )}

          <Tooltip title="Testar som">
            <IconButton
              size="small"
              onClick={handleTestSound}
              sx={{
                border: isDark ? '1px solid #243240' : '1px solid #E5E7EB',
                color: isDark ? '#CBD5E1' : '#374151',
              }}
            >
              <Iconify icon="solar:bell-bing-bold" width={18} />
            </IconButton>
          </Tooltip>

          <Tooltip title={prefs.soundEnabled ? 'Som ativo' : 'Som mudo'}>
            <IconButton
              size="small"
              onClick={() => {
                const next = !prefs.soundEnabled;
                updatePrefs({ soundEnabled: next });
                if (next) unlockKitchenAudio().catch(() => {});
              }}
              sx={{
                border: isDark ? '1px solid #243240' : '1px solid #E5E7EB',
                color: prefs.soundEnabled
                  ? isDark
                    ? '#38D399'
                    : '#16A34A'
                  : isDark
                    ? '#64748B'
                    : '#9CA3AF',
              }}
            >
              <Iconify
                icon={prefs.soundEnabled ? 'solar:volume-loud-bold' : 'solar:volume-cross-bold'}
                width={18}
              />
            </IconButton>
          </Tooltip>

          <Button
            size="small"
            variant="outlined"
            onClick={handleToggleFullscreen}
            startIcon={
              <Iconify
                icon={isFullscreen ? 'solar:quit-full-screen-bold' : 'solar:full-screen-bold'}
                width={16}
              />
            }
            sx={{
              borderColor: isDark ? '#243240' : '#D1D5DB',
              color: isDark ? '#E2E8F0' : '#374151',
              fontWeight: 700,
              fontSize: 12,
              px: 1.25,
            }}
          >
            {isFullscreen ? 'Sair' : 'Tela cheia'}
          </Button>
        </Stack>
      </Box>

      {/* Autoplay Unlock Banner */}
      {prefs.soundEnabled && audioState === 'suspended' && (
        <Box
          onClick={() => {
            unlockKitchenAudio()
              .then((st) => {
                if (st === 'running') toast.success('Alertas sonoros ativados!');
              })
              .catch(() => {});
          }}
          sx={{
            px: 2,
            py: 0.75,
            bgcolor: '#F59E0B',
            color: '#111827',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 1,
            flexShrink: 0,
          }}
        >
          <Iconify icon="solar:volume-loud-bold" width={18} />
          <Typography sx={{ fontWeight: 800, fontSize: 13 }}>
            Clique aqui (ou em qualquer lugar da tela) para ativar os alertas sonoros nesta TV/tablet
          </Typography>
        </Box>
      )}

      {/* Main Board */}
      {prefs.mode === 'kitchen' && (
        <KitchenStationBoard
          orders={stationOrders}
          station={activeStation}
          nextStationName={nextStationName}
          productCategoryById={productCategoryById}
          columns={prefs.columns}
          fontScale={prefs.fontScale}
          nowMs={nowMs}
          targetMinutes={prefs.targetMinutes}
          updatingId={updatingId}
          onToggleItemCheck={handleToggleItemCheck}
          onConcludeOrder={handleConcludeOrder}
          onPrintOrder={(order) => setPrintOrder(order)}
        />
      )}

      {prefs.mode === 'pickup' && (
        <PickupDisplayBoard
          preparing={pickupData.preparing}
          ready={pickupData.ready}
          highlightedIds={highlightedIds}
        />
      )}

      {prefs.mode === 'delivery' && (
        <DeliveryDisplayBoard
          preparing={deliveryData.preparing}
          ready={deliveryData.ready}
          outForDelivery={deliveryData.outForDelivery}
          highlightedIds={highlightedIds}
          nowMs={nowMs}
        />
      )}

      {/* Monitor Mode / Station Switcher Menu */}
      <Menu
        anchorEl={menuAnchorEl}
        open={Boolean(menuAnchorEl)}
        onClose={() => setMenuAnchorEl(null)}
        PaperProps={{ sx: { minWidth: 230 } }}
      >
        <Typography
          variant="overline"
          sx={{ px: 2, py: 0.75, display: 'block', color: 'text.secondary' }}
        >
          Praças da Cozinha
        </Typography>
        {stations.map((st) => (
          <MenuItem
            key={st.id}
            selected={prefs.mode === 'kitchen' && activeStation.id === st.id}
            onClick={() => handleSelectMode('kitchen', st.id)}
          >
            <ListItemIcon sx={{ minWidth: 26 }}>
              <Box
                sx={{
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  bgcolor: st.color,
                }}
              />
            </ListItemIcon>
            <ListItemText primary={st.name} />
          </MenuItem>
        ))}

        <Divider sx={{ my: 0.75 }} />

        <Typography
          variant="overline"
          sx={{ px: 2, py: 0.5, display: 'block', color: 'text.secondary' }}
        >
          Telas de TV
        </Typography>

        <MenuItem
          selected={prefs.mode === 'pickup'}
          onClick={() => handleSelectMode('pickup')}
        >
          <ListItemIcon sx={{ minWidth: 28 }}>
            <Iconify icon="solar:shop-bold" width={18} />
          </ListItemIcon>
          <ListItemText primary="Retirada (Balcão / TV)" />
        </MenuItem>

        <MenuItem
          selected={prefs.mode === 'delivery'}
          onClick={() => handleSelectMode('delivery')}
        >
          <ListItemIcon sx={{ minWidth: 28 }}>
            <Iconify icon="solar:scooter-bold" width={18} />
          </ListItemIcon>
          <ListItemText primary="Entregadores (TV)" />
        </MenuItem>
      </Menu>

      {/* Kitchen Ticket Print Dialog */}
      {printOrder && (
        <OrderTicketPrintDialog
          open={Boolean(printOrder)}
          onClose={() => setPrintOrder(null)}
          order={printOrder}
          enterprise={enterprise}
        />
      )}
    </Box>
  );
}
