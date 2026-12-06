/**
 * The app's icons, from the one logo the product has.
 *
 * `public/brand/mark.png` is the master: 512×512, a full-bleed square — the
 * white dolphin leaping over a parcel on golden orange. Nothing is traced or
 * redrawn; every size below is that picture, resized.
 *
 *   icon-192 / icon-512   — what the launcher shows.
 *   maskable-512          — what Android crops into whatever shape the phone
 *                           uses. The art is shrunk to ~86% over a gradient
 *                           taken from its own colours, so the dolphin's
 *                           tail stays inside the safe circle (the inner 80%)
 *                           and the margin shows no seam.
 *   apple-touch-icon      — 180px, because iOS does not read the manifest.
 *   favicon-32 / favicon.ico — the tab; 16/32/48 inside the .ico.
 */
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const mark = readFileSync('public/brand/mark.png');
const OUT = 'public/icons';

async function plain(size, name) {
  await sharp(mark).resize(size, size, { fit: 'cover' }).png().toFile(`${OUT}/${name}`);
  console.log(name);
}

async function maskable(size) {
  // The picture is a rounded card with a lit rim, painted inside the square.
  // Extending its edges smears that rim into stripes, so the margin is built
  // instead: a plain vertical gradient sampled from the picture's left-hand
  // side (clear of the dolphin), with the card's INTERIOR laid over it,
  // shrunk to 86.5% and feathered. The art ends inside the 80% safe circle.
  const master = await sharp(mark).resize(512, 512, { fit: 'cover' }).png().toBuffer();
  const strip = await sharp(master)
    .extract({ left: 36, top: 0, width: 26, height: 512 })
    .resize(1, 512, { fit: 'fill' })
    .blur(8)
    .resize(size, size, { fit: 'fill' })
    .png()
    .toBuffer();

  const inset = 34; // the rim, in master pixels
  const inner = Math.round((512 - 2 * inset) * 0.865 * (size / 512));
  const feather = Math.max(2, Math.round(10 * (size / 512)));
  const art = await sharp(master)
    .extract({ left: inset, top: inset, width: 512 - 2 * inset, height: 512 - 2 * inset })
    .resize(inner, inner)
    .png()
    .toBuffer();
  const maskSvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${inner}" height="${inner}">` +
      `<rect x="${feather}" y="${feather}" width="${inner - 2 * feather}" height="${inner - 2 * feather}" fill="#fff"/></svg>`
  );
  const mask = await sharp(maskSvg).blur(feather / 2.5).png().toBuffer();
  const feathered = await sharp(art)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  await sharp(strip)
    .composite([{ input: feathered, gravity: 'center' }])
    .png()
    .toFile(`${OUT}/maskable-${size}.png`);
  console.log(`maskable-${size}.png`);
}

await plain(192, 'icon-192.png');
await plain(512, 'icon-512.png');
await plain(180, 'apple-touch-icon.png');
await plain(32, 'favicon-32.png');
await maskable(512);
// sharp cannot write .ico; `public/favicon.ico` is a PNG-in-ICO built from
// the same master (16/32/48) — regenerate it with any ICO writer.
