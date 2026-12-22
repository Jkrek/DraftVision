import React, { useEffect, useState } from 'react';
import { hasPhoto, photoFor } from '../lib/media';

/* A player's cutout, or his ESPN headshot, or `fallback` when neither loads.
   `className` gets "-head" added for a headshot, which is a different shape. */
export default function PlayerPhoto({ id, name, className = '', fallback = null, lazy = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [id]);
  const src = photoFor(id);
  if (!src || failed) return fallback;
  return (
    <img
      className={hasPhoto(id) ? className : `${className} ${className}-head`}
      src={src}
      alt={name || ''}
      loading={lazy ? 'lazy' : undefined}
      onError={() => setFailed(true)}
    />
  );
}
