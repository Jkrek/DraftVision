import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView } from '../lib/api';
import META from '../lib/pageMeta.json';
import { isKnownPath } from '../lib/routes';

/*
 * PageMeta — per-route <title> + description, and one page-view beacon per
 * navigation. Every route used to share one title, so nothing but the home
 * page had anything distinct for a search result or a shared link to show.
 */

const SITE = 'DraftVision';

const NOT_FOUND = ['Page not found', 'This address does not match a DraftVision page.'];

export function setDescription(text) {
  const el = document.querySelector('meta[name="description"]');
  if (el && text) el.setAttribute('content', text);
}

function PageMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const m = META[pathname] || (pathname.startsWith('/team-needs/') ? META['/team-needs'] : null);
    if (m) {
      document.title = pathname === '/' ? m[0] : `${m[0]} · ${SITE}`;
      setDescription(m[1]);
    } else if (pathname.startsWith('/player/')) {
      // PlayerPage sets the title and description once the player has loaded
    } else if (!isKnownPath(pathname)) {
      document.title = `${NOT_FOUND[0]} · ${SITE}`;
      setDescription(NOT_FOUND[1]);
    } else {
      document.title = SITE;
    }
    if (pathname !== '/insights') trackPageView(pathname);
  }, [pathname]);

  return null;
}

export default PageMeta;
