import React, { useEffect, useState } from 'react';

/* ESPN headshot. About one player in five has none; then `fallback`, or
   nothing, and the layout around it closes up. */
export default function Headshot({ id, name = '', className, fallback = null, lazy = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [id]);
  if (!id || failed) return fallback;
  return (
    <img
      className={className}
      src={`https://a.espncdn.com/i/headshots/college-football/players/full/${id}.png`}
      alt={name}
      loading={lazy ? 'lazy' : undefined}
      onError={() => setFailed(true)}
    />
  );
}
