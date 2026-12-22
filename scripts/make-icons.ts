// Draws the app icons from the brand colours in src/lib/brand-colors.ts.
//   npx tsx scripts/make-icons.ts
// Writes src/app/icon.svg (browser tab), src/app/apple-icon.png (iPhone home screen)
// and public/icons/*.png (Android, from the manifest, and the phone reminder badge). Run it again after changing a colour.
import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { LATERITE, TAG_YELLOW } from "../src/lib/brand-colors";

// The "b" from the logo, drawn in a 40 x 40 box.
const glyph = (scale: number) => {
  // Scale around the centre of the box so the letter stays centred.
  const shift = 20 * (1 - scale);
  return (
    `<g transform="translate(${shift} ${shift}) scale(${scale})">` +
    `<path d="M13 8.5v23" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/>` +
    `<circle cx="21.5" cy="23" r="7.4" fill="none" stroke="#fff" stroke-width="4.2"/>` +
    `<circle cx="21.5" cy="23" r="2.6" fill="${TAG_YELLOW}"/></g>`
  );
};
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${body}</svg>`;

/** Rounded tile, like the logo: browser tab and "any" icons. */
const tile = svg(`<rect width="40" height="40" rx="12" fill="${LATERITE}"/>${glyph(1)}`);
/** Full square, letter inside the safe zone, for Android to cut into its own shape. */
const maskable = svg(`<rect width="40" height="40" fill="${LATERITE}"/>${glyph(0.68)}`);
/**
 * The small icon Android shows in the status bar with a phone reminder. Android uses only its
 * shape (white on clear), so it is the "b" alone, with the dot cut out.
 */
const badge = svg(
  `<g transform="translate(-2.4 -4.4) scale(1.2)">` +
    `<path d="M13 8.5v23" stroke="#fff" stroke-width="4.2" stroke-linecap="round"/>` +
    `<circle cx="21.5" cy="23" r="7.4" fill="none" stroke="#fff" stroke-width="4.2"/></g>`,
);
/** Full square; iOS rounds the corners itself. */
const apple = svg(`<rect width="40" height="40" fill="${LATERITE}"/>${glyph(0.85)}`);

async function png(source: string, size: number, out: string, flatten: boolean) {
  let img = sharp(Buffer.from(source), { density: (72 * size) / 40 }).resize(size, size);
  if (flatten) img = img.flatten({ background: LATERITE });
  await img.png({ compressionLevel: 9 }).toFile(out);
  console.log("wrote", out);
}

async function main() {
  writeFileSync("src/app/icon.svg", tile);
  console.log("wrote src/app/icon.svg");
  await png(tile, 192, "public/icons/icon-192.png", false);
  await png(tile, 512, "public/icons/icon-512.png", false);
  await png(maskable, 192, "public/icons/maskable-192.png", true);
  await png(maskable, 512, "public/icons/maskable-512.png", true);
  await png(apple, 180, "src/app/apple-icon.png", true);
  await png(badge, 96, "public/icons/badge-96.png", false);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
