/** IGDB image CDN. Sizes: https://api-docs.igdb.com/#images */
export type ImageSize = 'cover_small' | 'cover_big' | 'cover_big_2x' | '720p' | '1080p' | 'screenshot_big';

export const igdbImage = (imageId: string, size: ImageSize = 'cover_big') =>
  `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg`;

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
