/* The jersey you click is the jersey you land on: it flies from the list to
   the top of the player's page. Browsers without view transitions, and people
   who ask for less motion, get an ordinary page change. */
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';

const LANDING = '.pp-page .stage-jersey';
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export const canTravel = () => typeof document !== 'undefined'
  && typeof document.startViewTransition === 'function'
  && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

async function landing() {
  for (let i = 0; i < 30; i += 1) {
    const el = document.querySelector(LANDING);
    if (el) return el;
    await wait(20); // eslint-disable-line no-await-in-loop
  }
  return null;
}

/* → a click handler for a link. `find` returns the jersey that should fly. */
export function useTravel(to, state, find) {
  const navigate = useNavigate();
  return (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !canTravel()) return;
    const from = find(e);
    if (!from) return;
    e.preventDefault();
    const root = document.documentElement;
    root.classList.add('is-traveling');
    from.style.viewTransitionName = 'jersey';
    let to_ = null;
    const move = document.startViewTransition(async () => {
      from.style.viewTransitionName = '';
      flushSync(() => navigate(to, { state }));
      window.scrollTo({ top: 0, behavior: 'instant' });
      to_ = await landing();
      if (to_) to_.style.viewTransitionName = 'jersey';
    });
    const done = () => {
      root.classList.remove('is-traveling');
      if (to_) to_.style.viewTransitionName = '';
    };
    move.ready.catch(() => {});
    move.finished.then(done, done);
  };
}
