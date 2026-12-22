import React, { useEffect, useState } from 'react';
import { logoFor } from '../lib/jersey';

export default function SchoolLogo({ teamId, className, lazy = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [teamId]);
  const src = logoFor(teamId);
  if (!src || failed) return null;
  return <img className={className} src={src} alt="" loading={lazy ? 'lazy' : undefined} onError={() => setFailed(true)} />;
}
