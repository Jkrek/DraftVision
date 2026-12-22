import React, { useState } from 'react';
import { useAuth0 } from '@auth0/auth0-react';
import { isAuth0Enabled } from '../../auth/config';
import { photoFor } from '../../lib/media';
import './SignUp.css';

export default function SignUp() {
  const [form, setForm] = useState({ name: '', email: '', role: 'fan', website: '' });
  // Safe without an Auth0Provider: the default context reports signed-out.
  const { isAuthenticated, user, loginWithRedirect } = useAuth0();
  const signedIn = isAuth0Enabled && isAuthenticated && user && user.email;
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const handleChange = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  // The form used to flip to "You're on the list" without sending anything.
  // It now saves the sign-up (POST /api/signup) and only confirms once the
  // server has said it was stored.
  const handleSubmit = async e => {
    e.preventDefault();
    if (sending || !form.name.trim() || !form.email.trim()) return;
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        setSubmitted(true);
      } else if (r.status === 429) {
        setError('Too many sign-ups from this connection. Try again in an hour.');
      } else {
        setError(data.error || 'That did not go through. Check the address and try again.');
      }
    } catch {
      setError('Could not reach DraftVision. Check your connection and try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="signup-page">
      <div className="signup-photo"><img src={photoFor('5079689')} alt="Colin Simmons of Texas" /></div>
      <div className="signup-panel">
        {signedIn && !submitted ? (
          <div className="signup-success">
            <div className="signup-success-mark" aria-hidden="true">✓</div>
            <h1>You're on the list</h1>
            <p className="signup-sub">
              You're signed in as <strong>{user.email}</strong>, which puts you on the
              early-access list. Look for one short email asking what you think.
            </p>
          </div>
        ) : submitted ? (
          <div className="signup-success">
            <div className="signup-success-mark" aria-hidden="true">✓</div>
            <h1>You're on the list</h1>
            <p className="signup-sub">
              Thanks, <strong>{form.name}</strong>. Look for one short email
              at <strong>{form.email}</strong> asking what you think. Reply to it
              any time, including to be taken off the list.
            </p>
          </div>
        ) : (
          <>
            <h1>Join DraftVision</h1>
            <p className="signup-sub">Get early access to new features and prospect insights.</p>

            <form onSubmit={handleSubmit} className="signup-form">
              <div className="field">
                <label htmlFor="signup-name">Full name</label>
                <input
                  id="signup-name"
                  className="input"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="Your name"
                  autoComplete="name"
                  maxLength={80}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="signup-email">Email address</label>
                <input
                  id="signup-email"
                  className="input"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="signup-role">I am a…</label>
                <select
                  id="signup-role"
                  className="input signup-select"
                  name="role"
                  value={form.role}
                  onChange={handleChange}
                >
                  <option value="fan">Football Fan</option>
                  <option value="analyst">Scout / Analyst</option>
                  <option value="coach">Coach / GM</option>
                  <option value="media">Media / Journalist</option>
                  <option value="dev">Developer</option>
                </select>
              </div>
              {/* Honeypot — hidden from people and assistive tech; a filled value marks a bot. */}
              <div className="signup-hp" aria-hidden="true">
                <label htmlFor="signup-website">Website</label>
                <input id="signup-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={handleChange} />
              </div>
              {error && <p className="signup-error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary btn-block" disabled={sending}>
                {sending ? 'Saving…' : 'Get early access'}
              </button>
            </form>

            {isAuth0Enabled && (
              <button
                type="button"
                className="btn btn-block signup-alt"
                onClick={() => loginWithRedirect({ appState: { returnTo: '/sign-up' } })}
              >
                Or sign in instead
              </button>
            )}
            <p className="signup-fineprint">
              Either way you get one short email asking for feedback, then a note when there is
              something new to test. Reply &ldquo;remove&rdquo; to any of them and your
              address is deleted.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
