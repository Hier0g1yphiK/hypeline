/** IGDB image CDN. Sizes: https://api-docs.igdb.com/#images */
export type ImageSize = 'cover_small' | 'cover_big' | 'cover_big_2x' | '720p' | '1080p' | 'screenshot_big';

export const igdbImage = (imageId: string, size: ImageSize = 'cover_big') =>
  `https://images.igdb.com/igdb/image/upload/t_${size}/${imageId}.jpg`;

export { PLATFORM_ORDER, PLATFORM_SHORT } from '@shared/platforms.ts';
