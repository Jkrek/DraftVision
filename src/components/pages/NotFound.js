import React from 'react';
import { Link } from 'react-router-dom';
import './NotFound.css';

/* Shown for any address the router does not know. The server answers the
   same addresses with a 404 status (dv_pages.py). */
export default function NotFound() {
  return (
    <div className="nf-page">
      <div className="nf-panel">
        <div className="nf-code" aria-hidden="true">404</div>
        <h1 className="nf-title">This page is not on the board</h1>
        <p className="nf-body">
          The address does not match a DraftVision page. It may have moved,
          or the link may have been cut short.
        </p>
        <div className="nf-actions">
          <Link className="dv-cta" to="/leaderboard">Browse the board</Link>
          <Link className="dv-cta dv-cta-ghost" to="/">Go to the home page</Link>
        </div>
        <p className="nf-hint">
          Looking for a player? Press <kbd>Ctrl</kbd> <kbd>K</kbd> (or <kbd>⌘</kbd> <kbd>K</kbd>) and type a name.
        </p>
      </div>
    </div>
  );
}
