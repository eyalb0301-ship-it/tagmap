/** Regenerates every icon from assets/logo.jpg: `node scripts/assets.mts`. Output is committed. */
import sharp from 'sharp';

const { width: W = 0 } = await sharp('assets/logo.jpg').metadata();
// The artwork has white outside its rounded corners. Cut it along a slightly tighter curve to lose the fringe.
const inset = Math.round(W * 0.006);
const size = W - inset * 2;
const cut = (rx: number) => Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${rx}" fill="#fff"/></svg>`);
const tile = await sharp('assets/logo.jpg').extract({ left: inset, top: inset, width: size, height: size }).ensureAlpha()
  .composite([{ input: cut(size * 0.225), blend: 'dest-in' }]).png().toBuffer();

// Opaque square for platforms that apply their own mask: a blurred copy fills the corners so no seam shows.
const square = async (scale: number) => {
  const inner = Math.round(size * scale);
  const pad = Math.floor((size - inner) / 2);
  const mark = await sharp(tile).resize(inner).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: '#14171c' } }).composite([{ input: mark, left: pad, top: pad }]).png().toBuffer();
};
const save = (img: Buffer, px: number, file: string) => sharp(img).resize(px).png({ palette: px < 256 }).toFile(`public/icons/${file}`);

await Promise.all([
  save(tile, 192, 'icon-192.png'), save(tile, 512, 'icon-512.png'), save(tile, 48, 'favicon.png'),
  save(await square(1), 180, 'apple-touch-icon.png'), save(await square(0.9), 512, 'maskable-512.png'),
  sharp(tile).resize(480).webp({ quality: 90 }).toFile('public/icons/logo.webp'),
]);
