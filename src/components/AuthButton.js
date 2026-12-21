import React, { useEffect } from 'react';
import { useAuth0 } from '@auth0/auth0-react';
import { isAuth0Enabled } from '../auth/config';

// Renders bare elements on purpose — Navbar.css styles them.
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
    return <button onClick={() => loginWithRedirect()}>Sign in</button>;
  }

  const label = user?.name || user?.email || 'Account';
  return (
    <>
      <span
        title={user?.email || undefined}
        style={{ fontSize: 13, color: 'var(--color-neutral-300)', whiteSpace: 'nowrap' }}
      >
        {label}
      </span>
      <button
        onClick={() =>
          logout({ logoutParams: { returnTo: window.location.origin } })
        }
      >
        Sign out
      </button>
    </>
  );
};

const AuthButton = () => {
  // Auth0 not configured: hide entirely, app works logged-out.
  if (!isAuth0Enabled) return null;
  return <AuthButtonInner />;
};

export default AuthButton;
