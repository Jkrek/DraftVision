import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth0 } from '@auth0/auth0-react';
import { isAuth0Enabled } from '../auth/config';

const GetAccess = () => <Link to="/sign-up" className="nav-cta">Get access</Link>;

/* A round button with the person's initial; it opens to their name and
   Sign out. Escape, a click elsewhere or tabbing away closes it. */
function Account({ label, onSignOut }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  return (
    <div
      className="nav-account"
      ref={ref}
      onBlur={(e) => { if (e.relatedTarget && !ref.current.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); ref.current.querySelector('button').focus(); } }}
    >
      <button
        type="button"
        className="nav-account-btn"
        aria-expanded={open}
        aria-label={`Account, signed in as ${label}`}
        onClick={() => setOpen((o) => !o)}
      >
        {label.trim().charAt(0).toUpperCase()}
      </button>
      {open && (
        <div className="nav-account-menu">
          <span>{label}</span>
          <button type="button" className="nav-signin" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}

const AuthButtonInner = () => {
  const { loginWithRedirect, logout, isAuthenticated, isLoading, user } = useAuth0();

  // Signing in and "Get access" are the same request from a visitor's side:
  // "I want in". So the first sign-in on this browser also puts the person
  // on the early-access list (POST /api/signup), which sends the one welcome
  // email. The server keeps one row per address, so a repeat is a no-op; the
  // localStorage flag just avoids asking again on every page load.
  useEffect(() => {
    if (!isAuthenticated || !user || !user.email || user.email_verified === false) return;
    const email = String(user.email).toLowerCase();
    const FLAG = 'dv_listed';
    try {
      if (localStorage.getItem(FLAG) === email) return;
    } catch { /* storage blocked: fall through and let the server dedupe */ }
    const name = user.name && user.name !== user.email ? user.name : email.split('@')[0];
    fetch('/api/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, role: 'fan', source: 'signin' }),
    })
      .then((r) => { if (r.ok) { try { localStorage.setItem(FLAG, email); } catch { /* ignore */ } } })
      .catch(() => { /* try again on the next visit */ });
  }, [isAuthenticated, user]);

  if (isLoading) return null;

  if (!isAuthenticated) {
    return (
      <>
        <button type="button" className="nav-signin" onClick={() => loginWithRedirect()}>Sign in</button>
        <GetAccess />
      </>
    );
  }

  return (
    <Account
      label={user?.name || user?.email || 'Account'}
      onSignOut={() => logout({ logoutParams: { returnTo: window.location.origin } })}
    />
  );
};

const AuthButton = () => {
  // Auth0 not configured: nobody can sign in, but they can still ask for access.
  if (!isAuth0Enabled) return <GetAccess />;
  return <AuthButtonInner />;
};

export default AuthButton;
