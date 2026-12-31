import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from './Icon';
import './Navbar.css';
import AuthButton from './AuthButton';
import LogoMark from './Logo';
import { PALETTE_OPEN_EVENT } from './CommandPalette';
import { SECTIONS, sectionFor } from '../lib/nav';

const openSearch = () => window.dispatchEvent(new Event(PALETTE_OPEN_EVENT));

/* The sections. Once in the header, and again as the bar at the bottom
   of a phone; CSS shows one of the two. */
function Sections({ current, className, label }) {
  const nav = useRef(null);
  const [mark, setMark] = useState(null); // where the red marker sits
  useLayoutEffect(() => {
    const place = () => {
      const on = nav.current && nav.current.querySelector('[aria-current]');
      setMark(on && on.offsetWidth ? { left: on.offsetLeft, width: on.offsetWidth } : null);
    };
    place();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [current]);
  return (
    <nav className={className} aria-label={label} ref={nav}>
      {mark && <i className="nav-mark" aria-hidden="true" style={{ width: mark.width, transform: `translateX(${mark.left}px)` }} />}
      {SECTIONS.map((s) => (
        <Link key={s.label} to={s.to} className="nav-section" aria-current={s === current ? 'true' : undefined}>
          <span className="nav-long">{s.label}</span>
          <span className="nav-short">{s.short || s.label}</span>
        </Link>
      ))}
    </nav>
  );
}

function Navbar() {
  const { pathname } = useLocation();
  const current = sectionFor(pathname);
  const here = useRef(null);

  // The row scrolls sideways on a phone; keep the current page in view.
  useEffect(() => {
    const el = here.current;
    if (el && el.parentNode) el.parentNode.scrollLeft = el.offsetLeft - 20;
  }, [pathname]);

  return (
    <>
      <header className="navbar">
        <div className="navbar-row">
          <Link to="/" className="navbar-logo">
            <LogoMark size={40} />
            DraftVision
          </Link>
          <Sections current={current} className="nav-sections" label="Main" />
          <div className="nav-right">
            <button type="button" className="nav-find" onClick={openSearch}>
              <Icon name="search" />
              <span>Find a player</span>
            </button>
            <AuthButton />
          </div>
        </div>
        {/* The home page is the board and nothing else; its section's other
            pages are linked under it. */}
        {current && current.pages.length > 1 && pathname !== '/' && (
          <nav className="nav-pages" aria-label={`${current.label} pages`}>
            <div className="nav-pages-row">
              {current.pages.map((p) => {
                const on = pathname === p.to || pathname.startsWith(`${p.to}/`);
                const isHere = p.to === '/' ? false : on;
                return (
                  <Link
                    key={p.to}
                    to={p.to}
                    ref={isHere ? here : null}
                    className="nav-page"
                    aria-current={isHere ? 'page' : undefined}
                  >
                    {p.label}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>
      <Sections current={current} className="nav-bottom" label="Main, bottom of the screen" />
    </>
  );
}

export default Navbar;
