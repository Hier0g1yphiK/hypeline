import { useState } from 'react';
import { igdbImage } from '@/lib/igdb.ts';

/** Cover art with a lazy 1x/2x source and a starfield fallback when IGDB has no cover. */
export function Cover({ imageId, name, className = '' }: { imageId: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);

  if (!imageId || failed) {
    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
    return (
      <div
        className={`grid place-items-center bg-[radial-gradient(circle_at_30%_20%,rgb(139_108_255/0.35),transparent_55%),radial-gradient(circle_at_80%_90%,rgb(34_211_238/0.2),transparent_50%)] bg-surface-2 ${className}`}
        role="img"
        aria-label={`${name} (no cover art)`}
      >
        <span className="font-display text-3xl font-semibold tracking-tight text-ink/70">{initials}</span>
      </div>
    );
  }

  return (
    <img
      crossOrigin="anonymous"
      src={igdbImage(imageId, 'cover_big')}
      srcSet={`${igdbImage(imageId, 'cover_big')} 1x, ${igdbImage(imageId, 'cover_big_2x')} 2x`}
      alt={`${name} cover art`}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
