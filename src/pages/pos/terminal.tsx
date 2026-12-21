import { Helmet } from 'react-helmet-async';

import { CONFIG } from 'src/config-global';
import { useTranslate } from 'src/locales';

import { TableAlertFloatingBanner } from 'src/components/table-alert-banner/table-alert-floating-banner';

import { PosCheckoutView } from 'src/sections/pos/view/pos-checkout-view';

// ----------------------------------------------------------------------

export default function PosTerminalPage() {
  const { t } = useTranslate('common');

  return (
    <>
      <Helmet>
        <title>{`${t('pos.checkoutHeading')} | ${CONFIG.site.name}`}</title>
      </Helmet>

      <PosCheckoutView standalone />
      <TableAlertFloatingBanner />
    </>
  );
}
