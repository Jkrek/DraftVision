/* Which addresses the router serves — shared by PageMeta (title) and the
   not-found page. Keep in step with the <Route> list in App.js and with
   dv_pages.py, which answers the same question on the server. */
import META from './pageMeta.json';

const OTHER = ['/edge', '/insights'];

export function isKnownPath(pathname) {
  const p = `/${String(pathname || '').replace(/^\/+|\/+$/g, '')}`;
  return Object.prototype.hasOwnProperty.call(META, p)
    || OTHER.includes(p)
    || p.startsWith('/team-needs/')
    || p.startsWith('/player/');
}
