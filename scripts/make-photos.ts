// Makes the small photo files the app serves, from the full-size originals.
//   npx tsx scripts/make-photos.ts
// The originals are kept in assets/photos/originals/ but not in git (they are several MB each);
// where each one comes from is in assets/photos/SOURCES.md.
import sharp from "sharp";
import { mkdirSync, statSync } from "node:fs";

const ORIGINALS = "assets/photos/originals";
const OUT = "public/photos";

/** Crops the biggest box of the given shape, placed like CSS object-position (percent). */
async function crop(file: string, aspect: number, xPct: number, yPct: number) {
  const img = sharp(`${ORIGINALS}/${file}`).rotate();
  const { width = 0, height = 0 } = await img.metadata();
  const w = Math.min(width, Math.round(height * aspect));
  const h = Math.min(height, Math.round(w / aspect));
  return img.extract({
    left: Math.round(((width - w) * xPct) / 100),
    top: Math.round(((height - h) * yPct) / 100),
    width: w,
    height: h,
  });
}

/**
 * Zooms in: a box of the given shape, `widthPct` of the photo wide, centred on (cx, cy) percent
 * (moved back inside the photo if it would run off an edge).
 */
async function zoom(file: string, aspect: number, cx: number, cy: number, widthPct: number) {
  const img = sharp(`${ORIGINALS}/${file}`).rotate();
  const { width = 0, height = 0 } = await img.metadata();
  const w = Math.min(width, Math.round((width * widthPct) / 100), Math.round(height * aspect));
  const h = Math.min(height, Math.round(w / aspect));
  const clamp = (v: number, max: number) => Math.max(0, Math.min(max, Math.round(v)));
  return img.extract({
    left: clamp((width * cx) / 100 - w / 2, width - w),
    top: clamp((height * cy) / 100 - h / 2, height - h),
    width: w,
    height: h,
  });
}

/** Lowers the quality until the file is under the limit. */
async function save(image: ReturnType<typeof sharp>, out: string, maxKB: number) {
  const buf = await image.toBuffer();
  for (let quality = 72; quality >= 30; quality -= 4) {
    await sharp(buf).webp({ quality, effort: 6 }).toFile(out);
    const kb = statSync(out).size / 1024;
    if (kb < maxKB) return console.log(`${out}  ${kb.toFixed(1)} KB  (quality ${quality})`);
  }
  throw new Error(`${out} is still over ${maxKB} KB`);
}

// Add animal buttons: square, 288 px (sharp on phones with 3× screens at ~100 px).
// Positions keep the face and body in the square (same numbers as CSS object-position).
const animals = {
  pig: [70, 50],
  goat: [39, 50],
  sheep: [50, 100],
  cattle: [60, 50],
  rabbit: [100, 50],
} as const;

// The due date calculator: one big photo per animal, with the yellow tag over its bottom left
// corner, so each face is kept up and to the right. Tall 4:5 for wide screens (720 px: sharp at
// 2× on the 21rem box), short 3:2 for phones (960 px). `at` works like CSS object-position.
type Cut = { file: string } & ({ at: readonly [number, number] } | { zoom: readonly [number, number, number] });
const calculator: Record<string, { tall: Cut; phone: Cut }> = {
  pig: { tall: { file: "pig.jpg", at: [67, 50] }, phone: { file: "pig.jpg", at: [50, 50] } },
  goat: { tall: { file: "goat.jpg", at: [42, 50] }, phone: { file: "goat.jpg", at: [50, 50] } },
  // A ewe with her lamb, and a cow with her calf, zoomed in so mother and young fill the picture.
  // Zoom is [centre x %, centre y %, width % of the photo].
  sheep: { tall: { file: "sheep-and-lamb.jpg", zoom: [52, 60, 66] }, phone: { file: "sheep-and-lamb.jpg", zoom: [51, 59.5, 78] } },
  cattle: { tall: { file: "cattle-herd.jpg", zoom: [48.5, 50.5, 43] }, phone: { file: "cattle-herd.jpg", zoom: [41, 48.5, 45] } },
  rabbit: { tall: { file: "rabbit.jpg", at: [64, 50] }, phone: { file: "rabbit.jpg", at: [50, 50] } },
};
const cut = (c: Cut, aspect: number) => ("at" in c ? crop(c.file, aspect, ...c.at) : zoom(c.file, aspect, ...c.zoom));

// The landing page sow: her face is lower left, the piglets lower right, so the top is cut.
const SOW: [number, number] = [25, 80];

async function main() {
  mkdirSync(`${OUT}/animals`, { recursive: true });
  mkdirSync(`${OUT}/landing`, { recursive: true });
  mkdirSync(`${OUT}/calculator`, { recursive: true });

  for (const [name, [x, y]] of Object.entries(animals)) {
    const square = await crop(`${name}.jpg`, 1, x, y);
    await save(square.resize(288, 288), `${OUT}/animals/${name}.webp`, 15);
  }

  for (const [name, { tall, phone }] of Object.entries(calculator)) {
    await save((await cut(tall, 4 / 5)).resize(720, 900), `${OUT}/calculator/${name}-tall.webp`, 90);
    await save((await cut(phone, 3 / 2)).resize(960, 640), `${OUT}/calculator/${name}-phone.webp`, 60);
  }

  // Phones: one 4:3 file, already cut to the box the page shows (1080 px: sharp on 2.6× screens).
  await save((await crop("sow-and-piglets.jpg", 4 / 3, ...SOW)).resize(1080), `${OUT}/landing/sow-phone.webp`, 100);
  // Wider screens: the whole photo; the page cuts it with object-position.
  for (const width of [1280, 1920, 2560]) {
    await save(
      sharp(`${ORIGINALS}/sow-and-piglets.jpg`).rotate().resize(width),
      `${OUT}/landing/sow-${width}.webp`,
      width === 1280 ? 150 : width === 1920 ? 260 : 420,
    );
  }
}

main();
