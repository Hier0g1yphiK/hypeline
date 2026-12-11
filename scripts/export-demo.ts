/**
 * Writes public/demo-data.json: today's stored games plus genres and platforms,
 * straight from IGDB. The app uses it in demo mode (no Supabase configured).
 * The file is gitignored because it contains IGDB content.
 *
 *   npm run export:demo
 */
import { writeFileSync } from 'node:fs';
import { createIgdbClient } from '../supabase/functions/_shared/igdb/client.ts';
import { fetchUpcoming } from '../supabase/functions/_shared/igdb/upcoming.ts';

const igdb = createIgdbClient({
  clientId: process.env.IGDB_CLIENT_ID ?? '',
  clientSecret: process.env.IGDB_CLIENT_SECRET ?? '',
});

const { games, lookups } = await fetchUpcoming(igdb);

const stored = games
  .filter((g) => g.stored)
  .map(({ row }) => {
    const { platform_releases: _pr, igdb_updated_at: _u, ...game } = row;
    return game;
  });

const usedGenres = new Set(stored.flatMap((g) => g.genre_ids));
const usedPlatforms = new Set(stored.flatMap((g) => g.platform_ids));
const usedThemes = new Set(stored.flatMap((g) => g.theme_ids));

const data = {
  generated_at: new Date().toISOString(),
  genres: [...lookups.genres.values()]
    .filter((g) => usedGenres.has(g.id))
    .map(({ id, name, slug }) => ({ id, name, slug }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  themes: [...lookups.themes.values()]
    .filter((t) => usedThemes.has(t.id))
    .map(({ id, name, slug }) => ({ id, name, slug }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  platforms: [...lookups.platforms.values()]
    .filter((p) => usedPlatforms.has(p.id) || p.isMajor)
    .map(({ id, name, slug, isMajor }) => ({ id, name, slug, is_major: isMajor }))
    .sort((a, b) => a.name.localeCompare(b.name)),
  games: stored,
};

writeFileSync('public/demo-data.json', JSON.stringify(data));
console.log(`Wrote public/demo-data.json: ${stored.length} games, ${data.genres.length} genres, ${data.platforms.length} platforms`);
