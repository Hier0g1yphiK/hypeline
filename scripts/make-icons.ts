/**
 * Renders the app icons from one design, so web, iOS and (phase 6) macOS match.
 *   npm run icons
 * Outputs:
 *   public/icons/icon-{192,512}.png       "any" purpose: rounded square, transparent corners
 *   public/icons/maskable-512.png         full-bleed, logo inside the 80% safe zone
 *   public/icons/apple-touch-icon.png     180px full-bleed (iOS rounds it)
 *   public/icons/badge-96.png             Android notification badge (white on transparent)
 *   assets/icon-1024.png                  macOS app icon source (Apple grid: 824px squircle, transparent margin)
 *                                         → `npm run tauri:icons` makes src-tauri/icons from it
 *   src-tauri/icons/tray@2x.png           menu bar template icon (black + alpha; macOS tints it)
 */
import { Resvg } from '@resvg/resvg-js';
import { mkdirSync, writeFileSync } from 'node:fs';

/** The mark: a rising line ending in a cyan dot, on a violet glow. `scale` shrinks it about the centre. */
function svg({ rounded, scale }: { rounded: boolean; scale: number }): string {
  const t = `translate(512 512) scale(${scale}) translate(-512 -512)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <radialGradient id="glow" cx="50%" cy="46%" r="50%">
      <stop offset="0" stop-color="#b9a6ff" stop-opacity=".9"/>
      <stop offset=".5" stop-color="#7c5cff" stop-opacity=".45"/>
      <stop offset="1" stop-color="#7c5cff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d0f1a"/><stop offset="1" stop-color="#05060a"/>
    </linearGradient>
  </defs>
  <rect width="1024" height="1024" ${rounded ? 'rx="228"' : ''} fill="url(#bg)"/>
  <g transform="${t}">
    <circle cx="512" cy="512" r="360" fill="url(#glow)"/>
    <path d="M224 672 L416 480 L544 576 L800 320" fill="none" stroke="#efeaff" stroke-width="64" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="800" cy="320" r="64" fill="#22d3ee"/>
  </g>
</svg>`;
}

function render(source: string, size: number, out: string) {
  const png = new Resvg(source, { fitTo: { mode: 'width', value: size } }).render().asPng();
  writeFileSync(out, png);
  console.log(`${out} (${size}px)`);
}

const any = svg({ rounded: true, scale: 0.92 });
const bleed = svg({ rounded: false, scale: 0.72 }); // maskable safe zone = central 80%

writeFileSync('assets/icon.svg', any);
render(any, 192, 'public/icons/icon-192.png');
render(any, 512, 'public/icons/icon-512.png');
render(bleed, 512, 'public/icons/maskable-512.png');
render(bleed, 180, 'public/icons/apple-touch-icon.png');
// macOS: the system doesn't mask icons, so draw the rounded square on Apple's grid
// (824 × 824 in a 1024 canvas, corner radius ≈ 185) with transparent margins.
const mac = svg({ rounded: true, scale: 0.92 })
  .replace('viewBox="0 0 1024 1024">', 'viewBox="0 0 1024 1024"><g transform="translate(100 100) scale(0.8047)">')
  .replace(/<\/svg>$/, '</g></svg>');
render(mac, 1024, 'assets/icon-1024.png');

// Menu bar: 22pt tall @2x. Template images use only the alpha channel.
mkdirSync('src-tauri/icons', { recursive: true });
const tray = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44">
  <path d="M7 30 L17 20 L24 25.5 L35 14.5" fill="none" stroke="#000" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="36" cy="13.5" r="4" fill="#000"/>
</svg>`;
render(tray, 44, 'src-tauri/icons/tray@2x.png');

// Android tints the badge itself and only uses its alpha channel.
const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <path d="M160 704 L400 464 L560 584 L864 280" fill="none" stroke="#fff" stroke-width="112" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
render(badge, 96, 'public/icons/badge-96.png');
