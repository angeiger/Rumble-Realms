import type { CardId } from '@rumble-realms/engine';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { portraitUrl } from '../render/artManifest.ts';
import { getFigureImage } from '../render/figureImages.ts';
import type { Team } from '../render/figures.ts';

/**
 * Figure of a unit as an image: its portrait, or the old drawing if there is none or it cannot be
 * loaded. An empty placeholder while the drawing is made or without WebGL.
 */
export function FigureImage({
  card,
  team = 'own',
  className = '',
  lazy = false,
}: {
  card: CardId;
  team?: Team;
  className?: string;
  /** The portrait is only loaded once it is on the screen (pages next to the title screen). */
  lazy?: boolean;
}): ReactElement {
  const [src, setSrc] = useState('');
  const url = portraitUrl(card, team);
  const [broken, setBroken] = useState<string | null>(null);
  const portrait = url === broken ? null : url;
  const [seen, setSeen] = useState(!lazy || typeof IntersectionObserver === 'undefined');
  const placeholder = useRef<HTMLSpanElement>(null);

  const waits = portrait !== null && !seen;
  useEffect(() => {
    const el = placeholder.current;
    if (!waits || el === null) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [waits]);

  const drawn = portrait === null;
  useEffect(() => {
    if (!drawn) return;
    let alive = true;
    void getFigureImage(card, team).then((next) => {
      if (alive) setSrc(next);
    });
    return () => {
      alive = false;
    };
  }, [card, team, drawn]);

  if (portrait !== null && seen) {
    return (
      <img
        className={`figure figure--portrait ${className}`}
        src={portrait}
        alt=""
        draggable={false}
        decoding="async"
        onError={() => setBroken(portrait)}
      />
    );
  }
  return drawn && src !== '' ? (
    <img className={`figure ${className}`} src={src} alt="" draggable={false} />
  ) : (
    <span
      ref={placeholder}
      className={`figure ${waits ? 'figure--waiting' : 'figure--placeholder'} ${className}`}
      aria-hidden="true"
    />
  );
}
