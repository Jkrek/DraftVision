import React from 'react';
import { Link } from 'react-router-dom';
import PageHero, { Cutout } from '../PageHero';
import { photoFor } from '../../lib/media';

/* Shown for any address the router does not know. The server answers the
   same addresses with a 404 status (dv_pages.py). */
export default function NotFound() {
  return (
    <PageHero
      size="tall"
      title="This page is not on the board"
      lede="It may have moved, or the link may have been cut short. Looking for a player? Use “Find a player” at the top."
      cutouts={<Cutout src={photoFor('5158949')} alt="Lamar Brown of LSU shouting" />}
    >
      <div className="ph-actions">
        <Link className="btn-primary" to="/">Go to the draft board</Link>
        <Link className="btn-outline" to="/leaderboard">See every player</Link>
      </div>
    </PageHero>
  );
}
