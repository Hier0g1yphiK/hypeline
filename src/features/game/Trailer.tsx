import { useState } from 'react';
import { PlayIcon } from '@/components/icons.tsx';

/**
 * Click-to-load YouTube embed. Shows the thumbnail first, so nothing from YouTube
 * loads (no cookies, no player JS) until someone actually presses play.
 * Uses youtube-nocookie.com.
 */
export function Trailer({ videoIds, title }: { videoIds: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const id = videoIds[index];
  if (!id) return null;

  return (
    <div>
      <div className="relative aspect-video overflow-hidden rounded-2xl border border-line bg-surface">
        {playing ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
            title={`${title} trailer`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="absolute inset-0 h-full w-full"
          />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} className="group absolute inset-0" aria-label={`Play ${title} trailer`}>
            <img
              src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`}
              crossOrigin="anonymous"
              alt=""
              loading="lazy"
              className="h-full w-full object-cover opacity-80 transition-opacity group-hover:opacity-100"
            />
            <span className="absolute inset-0 grid place-items-center">
              <span className="grid size-16 place-items-center rounded-full bg-void/70 text-ink shadow-glow backdrop-blur-md transition-transform group-hover:scale-105">
                <PlayIcon width={26} height={26} className="translate-x-0.5" />
              </span>
            </span>
          </button>
        )}
      </div>

      {videoIds.length > 1 && (
        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="More videos">
          {videoIds.slice(0, 8).map((v, i) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setIndex(i);
                setPlaying(true);
              }}
              aria-label={`Play video ${i + 1}`}
              aria-current={i === index}
              className={`relative aspect-video w-28 shrink-0 overflow-hidden rounded-lg border ${i === index ? 'border-accent/70' : 'border-line opacity-70 hover:opacity-100'}`}
            >
              <img src={`https://i.ytimg.com/vi/${v}/mqdefault.jpg`} crossOrigin="anonymous" alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
