/** Platform display helpers, shared by the frontend and Edge Functions. */

/** Short platform labels by IGDB slug. Anything unlisted falls back to IGDB's name. */
export const PLATFORM_SHORT: Record<string, string> = {
  win: 'PC',
  ps5: 'PS5',
  'series-x-s': 'Xbox Series',
  'switch-2': 'Switch 2',
  ps4: 'PS4',
  xboxone: 'Xbox One',
  switch: 'Switch',
  mac: 'Mac',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
};

/** Display order for platforms (majors first). */
export const PLATFORM_ORDER = ['win', 'ps5', 'series-x-s', 'switch-2', 'ps4', 'xboxone', 'switch', 'mac', 'linux', 'ios', 'android'];

/** Short labels for a set of platform slugs, in display order, de-duplicated. */
export function platformLabels(slugs: string[], fallbackNames: Map<string, string> = new Map()): string[] {
  const rank = (s: string) => {
    const i = PLATFORM_ORDER.indexOf(s);
    return i === -1 ? 99 : i;
  };
  return [...new Set([...slugs].sort((a, b) => rank(a) - rank(b)).map((s) => PLATFORM_SHORT[s] ?? fallbackNames.get(s) ?? s))];
}
