import type { SettingsState } from 'src/components/settings';
import type { NavSectionProps } from 'src/components/nav-section';
import type { Theme, SxProps, CSSObject, Breakpoint } from '@mui/material/styles';

import { useMemo, useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import Box from '@mui/material/Box';
import { useTheme } from '@mui/material/styles';
import { iconButtonClasses } from '@mui/material/IconButton';

import { paths } from 'src/routes/paths';

import { useBoolean } from 'src/hooks/use-boolean';
import { useOnlineOrdersMonitor } from 'src/hooks/use-online-orders-monitor';

import { allLangs } from 'src/locales';
import { varAlpha, stylesMode } from 'src/theme/styles';

import { bulletColor } from 'src/components/nav-section';
import { useSettingsContext } from 'src/components/settings';
import { PwaInstallButton } from 'src/components/pwa-install-button/pwa-install-button';
import { TableAlertFloatingBanner } from 'src/components/table-alert-banner/table-alert-floating-banner';

import {
  usePosFocusMode,
  PosFocusModeProvider,
} from 'src/sections/pos/pos-focus-mode-context';

import { useAuthContext } from 'src/auth/hooks';

import { Main } from './main';
import { NavMobile } from './nav-mobile';
import { layoutClasses } from '../classes';
import { NavVertical } from './nav-vertical';
import { NavHorizontal } from './nav-horizontal';
import { _account } from '../config-nav-account';
import { HeaderBase } from '../core/header-base';
import { useNavData } from '../config-nav-dashboard';
import { LayoutSection } from '../core/layout-section';
import { OfflineBanner } from '../components/offline-banner';
import { UserSwitchBanner } from '../components/user-switch-banner';

// ----------------------------------------------------------------------

export type DashboardLayoutProps = {
  sx?: SxProps<Theme>;
  children: React.ReactNode;
  data?: {
    nav?: NavSectionProps['data'];
  };
};

export function DashboardLayout(props: DashboardLayoutProps) {
  return (
    <PosFocusModeProvider>
      <DashboardLayoutContent {...props} />
    </PosFocusModeProvider>
  );
}

function DashboardLayoutContent({ sx, children, data }: DashboardLayoutProps) {
  const { focused: posFocused, setFocused: setPosFocused } = usePosFocusMode();
  const theme = useTheme();
  const { pathname } = useLocation();

  const mobileNavOpen = useBoolean();

  const settings = useSettingsContext();

  const navColorVars = useNavColorVars(theme, settings);

  const layoutQuery: Breakpoint = 'lg';

  const { activeCount, notifications } = useOnlineOrdersMonitor();

  const dashboardNavData = useNavData({ onlineOrdersCount: activeCount });
  const navData = data?.nav ?? dashboardNavData;

  const { user } = useAuthContext();
  const currentRole = typeof user?.role === 'string' ? user.role : undefined;
  const navSlotProps = { currentRole };

  const isNavMini = settings.navLayout === 'mini';

  const isNavHorizontal = settings.navLayout === 'horizontal';

  const isNavVertical = isNavMini || settings.navLayout === 'vertical';

  // Exit POS focus when leaving the checkout route (never on remount cleanup).
  useEffect(() => {
    const onPosCheckout =
      pathname === paths.dashboard.pos.root || pathname === `${paths.dashboard.pos.root}/`;
    if (!onPosCheckout && posFocused) {
      setPosFocused(false);
    }
  }, [pathname, posFocused, setPosFocused]);

  return (
    <>
      {!posFocused && (
        <NavMobile
          data={navData}
          open={mobileNavOpen.value}
          onClose={mobileNavOpen.onFalse}
          cssVars={navColorVars.section}
          slotProps={navSlotProps}
        />
      )}

      <LayoutSection
        /** **************************************
         * Header — keep mounted; hide with CSS so Outlet/cart never remounts
         *************************************** */
        headerSection={
          <Box
            sx={{
              display: posFocused ? 'none' : 'block',
              width: 1,
            }}
          >
            <HeaderBase
              layoutQuery={layoutQuery}
              disableElevation={isNavVertical}
              onOpenNav={mobileNavOpen.onTrue}
              data={{
                nav: navData,
                langs: allLangs,
                account: _account.filter(
                  (item) =>
                    item.href !== paths.dashboard.account.billing || user?.role === 'admin'
                ),
                notifications,
              }}
              slotsDisplay={{
                signIn: false,
                purchase: user?.role === 'admin',
                helpLink: false,
                contacts: false,
                notifications: true,
              }}
              slots={{
                rightAreaStart: <PwaInstallButton variant="icon" label="Instalar App" />,
                topArea: (
                  <>
                    <UserSwitchBanner />
                    <OfflineBanner />
                  </>
                ),
                bottomArea:
                  posFocused || !isNavHorizontal ? null : (
                    <NavHorizontal
                      data={navData}
                      layoutQuery={layoutQuery}
                      cssVars={navColorVars.section}
                      slotProps={navSlotProps}
                    />
                  ),
              }}
              slotProps={{
                toolbar: {
                  sx: {
                    [`& [data-slot="logo"]`]: {
                      display: 'none',
                    },
                    [`& [data-area="right"]`]: {
                      gap: { xs: 0, sm: 0.75 },
                    },
                    ...(isNavHorizontal && {
                      bgcolor: 'var(--layout-nav-bg)',
                      [`& .${iconButtonClasses.root}`]: {
                        color: 'var(--layout-nav-text-secondary-color)',
                      },
                      [theme.breakpoints.up(layoutQuery)]: {
                        height: 'var(--layout-nav-horizontal-height)',
                      },
                      [`& [data-slot="workspaces"]`]: {
                        color: 'var(--layout-nav-text-primary-color)',
                      },
                      [`& [data-slot="logo"]`]: {
                        display: 'none',
                        [theme.breakpoints.up(layoutQuery)]: { display: 'inline-flex' },
                      },
                      [`& [data-slot="divider"]`]: {
                        [theme.breakpoints.up(layoutQuery)]: {
                          display: 'flex',
                        },
                      },
                    }),
                  },
                },
                container: {
                  maxWidth: false,
                  sx: {
                    ...(isNavVertical && { px: { [layoutQuery]: 5 } }),
                  },
                },
              }}
            />
          </Box>
        }
        /** **************************************
         * Sidebar — keep mounted; hide via sx (Main covers viewport when focused)
         *************************************** */
        sidebarSection={
          isNavHorizontal ? null : (
            <NavVertical
              data={navData}
              isNavMini={isNavMini}
              layoutQuery={layoutQuery}
              cssVars={navColorVars.section}
              slotProps={navSlotProps}
              onToggleNav={() =>
                settings.onUpdateField(
                  'navLayout',
                  settings.navLayout === 'vertical' ? 'mini' : 'vertical'
                )
              }
              sx={
                posFocused
                  ? { display: 'none !important' }
                  : undefined
              }
            />
          )
        }
        /** **************************************
         * Footer
         *************************************** */
        footerSection={null}
        /** **************************************
         * Style
         *************************************** */
        cssVars={{
          ...navColorVars.layout,
          '--layout-transition-easing': 'linear',
          '--layout-transition-duration': '120ms',
          '--layout-nav-mini-width': '88px',
          '--layout-nav-vertical-width': '300px',
          '--layout-nav-horizontal-height': '64px',
          '--layout-dashboard-content-pt': theme.spacing(1),
          '--layout-dashboard-content-pb': theme.spacing(8),
          '--layout-dashboard-content-px': theme.spacing(5),
        }}
        sx={{
          [`& .${layoutClasses.hasSidebar}`]: {
            [theme.breakpoints.up(layoutQuery)]: {
              transition: theme.transitions.create(['padding-left'], {
                easing: 'var(--layout-transition-easing)',
                duration: 'var(--layout-transition-duration)',
              }),
              pl: posFocused
                ? 0
                : isNavMini
                  ? 'var(--layout-nav-mini-width)'
                  : 'var(--layout-nav-vertical-width)',
            },
          },
          ...sx,
        }}
      >
        <Main isNavHorizontal={isNavHorizontal} posFocused={posFocused}>
          {children}
        </Main>
      </LayoutSection>

      <TableAlertFloatingBanner />
    </>
  );
}

// ----------------------------------------------------------------------

function useNavColorVars(
  theme: Theme,
  settings: SettingsState
): Record<'layout' | 'section', CSSObject> {
  const {
    vars: { palette },
  } = theme;

  return useMemo(() => {
    switch (settings.navColor) {
      case 'integrate':
        return {
          layout: {
            '--layout-nav-bg': palette.background.default,
            '--layout-nav-horizontal-bg': varAlpha(palette.background.defaultChannel, 0.8),
            '--layout-nav-border-color': varAlpha(palette.grey['500Channel'], 0.12),
            '--layout-nav-text-primary-color': palette.text.primary,
            '--layout-nav-text-secondary-color': palette.text.secondary,
            '--layout-nav-text-disabled-color': palette.text.disabled,
            [stylesMode.dark]: {
              '--layout-nav-border-color': varAlpha(palette.grey['500Channel'], 0.08),
              '--layout-nav-horizontal-bg': varAlpha(palette.background.defaultChannel, 0.96),
            },
          },
          section: {},
        };
      case 'apparent':
        return {
          layout: {
            '--layout-nav-bg': palette.grey[900],
            '--layout-nav-horizontal-bg': varAlpha(palette.grey['900Channel'], 0.96),
            '--layout-nav-border-color': 'transparent',
            '--layout-nav-text-primary-color': palette.common.white,
            '--layout-nav-text-secondary-color': palette.grey[500],
            '--layout-nav-text-disabled-color': palette.grey[600],
            [stylesMode.dark]: {
              '--layout-nav-bg': palette.grey[800],
              '--layout-nav-horizontal-bg': varAlpha(palette.grey['800Channel'], 0.8),
            },
          },
          section: {
            // caption
            '--nav-item-caption-color': palette.grey[600],
            // subheader
            '--nav-subheader-color': palette.grey[600],
            '--nav-subheader-hover-color': palette.common.white,
            // item
            '--nav-item-color': palette.grey[500],
            '--nav-item-root-active-color': palette.primary.light,
            '--nav-item-root-open-color': palette.common.white,
            // bullet
            '--nav-bullet-light-color': bulletColor.dark,
            // sub
            ...(settings.navLayout === 'vertical' && {
              '--nav-item-sub-active-color': palette.common.white,
              '--nav-item-sub-open-color': palette.common.white,
            }),
          },
        };
      default:
        throw new Error(`Invalid color: ${settings.navColor}`);
    }
  }, [
    palette.background.default,
    palette.background.defaultChannel,
    palette.common.white,
    palette.grey,
    palette.primary.light,
    palette.text.disabled,
    palette.text.primary,
    palette.text.secondary,
    settings.navColor,
    settings.navLayout,
  ]);
}
