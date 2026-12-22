import React from 'react';
import './PageHero.css';

/*
 * PageHero — the top of every page but the board. Two kinds:
 *
 *   photo={{ src, alt, focus }}   a full photo on the right, cut on a slant
 *   cutouts={<…/>}                players standing in the red end zone
 *
 * `children` sit under the words (chips, buttons, counts).
 */
export default function PageHero({ title, lede, photo, cutouts, children, size = '' }) {
  const kind = photo ? 'ph-photo' : cutouts ? 'ph-zone' : 'ph-plain';
  return (
    <header className={`ph ${kind}${size ? ` ph-${size}` : ''}`}>
      <div className="ph-inner">
        <div className="ph-words">
          <h1>{title}</h1>
          {lede && <p className="ph-lede">{lede}</p>}
          {children}
        </div>
        {cutouts && <div className="ph-cutouts">{cutouts}</div>}
      </div>
      {photo && (
        <div className="ph-media">
          <img src={photo.src} alt={photo.alt || ''} style={photo.focus ? { objectPosition: photo.focus } : undefined} />
        </div>
      )}
    </header>
  );
}

/* One person in the end zone, with an optional line under his feet. */
export function Cutout({ src, alt, children }) {
  return (
    <figure className="ph-cutout">
      {children || <img src={src} alt={alt} />}
    </figure>
  );
}
