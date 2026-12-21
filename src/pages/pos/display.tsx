import { Helmet } from 'react-helmet-async';

import { CONFIG } from 'src/config-global';

import { PosDisplayView } from 'src/sections/pos/kitchen/display/pos-display-view';

// ----------------------------------------------------------------------

const metadata = { title: `Monitor Operacional | ${CONFIG.site.name}` };

export default function Page() {
  return (
    <>
      <Helmet>
        <title>{metadata.title}</title>
      </Helmet>

      <PosDisplayView />
    </>
  );
}
