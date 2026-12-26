// Makes the app icons and the logo from design/images/logo1.png. Run it again when the logo changes.
//
//   node scripts/make-icons.mjs
//
// The picture has no transparency, so the gold shape is cut out by its brightness. A hidden Edge or
// Chrome window does the drawing, because Node can't read pictures by itself.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const browser = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);
if (!browser) throw new Error('Neither Edge nor Chrome was found.');

const logo = readFileSync(new URL('../design/images/logo1.png', import.meta.url)).toString('base64');

// Runs in the browser, once the picture has loaded.
function draw(image) {
  const { naturalWidth: width, naturalHeight: height } = image;
  const canvas = (w, h = w) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const cut = canvas(width, height);
  const context = cut.getContext('2d');
  context.drawImage(image, 0, 0);
  const picture = context.getImageData(0, 0, width, height);
  const { data } = picture;
  // Red separates the gold (about 200 and up) from the dark tile and its glow (below 110).
  const [dark, gold] = [105, 175];
  const box = { left: width, top: height, right: 0, bottom: 0 };
  for (let i = 0; i < data.length; i += 4) {
    const alpha = Math.min(1, Math.max(0, (data[i] - dark) / (gold - dark)));
    // Takes the dark tile out of the half-transparent edge.
    [30, 30, 26].forEach((tile, c) => (data[i + c] = alpha ? Math.min(255, Math.max(0, (data[i + c] - (1 - alpha) * tile) / alpha)) : 0));
    data[i + 3] = Math.round(alpha * 255);
    if (alpha > 0.5) {
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
      box.left = Math.min(box.left, x);
      box.right = Math.max(box.right, x);
      box.top = Math.min(box.top, y);
      box.bottom = Math.max(box.bottom, y);
    }
  }
  context.putImageData(picture, 0, 0);
  const [w, h] = [box.right - box.left + 1, box.bottom - box.top + 1];

  /** A square with the gold shape in its middle. `fill` is the part of the square that the shape takes up. */
  const icon = (size, fill, { background, colour } = {}) => {
    const square = canvas(size);
    const paint = square.getContext('2d');
    const scale = (size * fill) / Math.max(w, h);
    paint.imageSmoothingQuality = 'high';
    paint.drawImage(cut, box.left, box.top, w, h, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
    const behind = (composite, style) => {
      paint.globalCompositeOperation = composite;
      paint.fillStyle = style;
      paint.fillRect(0, 0, size, size);
    };
    if (colour) behind('source-in', colour);
    if (background) behind('destination-over', background);
    return square.toDataURL('image/png').split(',')[1];
  };
  return {
    'icon.png': icon(1024, 0.68, { background: '#1C1B18' }),
    // Android may cut away everything outside the middle circle, which is two thirds as wide.
    'icon-foreground.png': icon(1024, 0.54),
    'icon-monochrome.png': icon(1024, 0.54, { colour: '#FFFFFF' }),
    'splash.png': icon(512, 0.9),
    'logo.png': icon(192, 1),
  };
}

const folder = mkdtempSync(join(tmpdir(), 'chordflow-icons-'));
const page = join(folder, 'page.html');
writeFileSync(
  page,
  `<body><img src="data:image/jpeg;base64,${logo}"><script>
  ${draw}
  onload = () => { document.body.textContent = JSON.stringify(draw(document.images[0])); };
  </script></body>`,
);
const html = execFileSync(
  browser,
  ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${join(folder, 'profile')}`, '--dump-dom', pathToFileURL(page).href],
  { maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], timeout: 60_000 },
).toString();
const found = /\{"icon\.png".*?\}/s.exec(html);
if (!found) throw new Error(`The browser drew nothing: ${html.slice(0, 300)}`);

const output = new URL('../assets/', import.meta.url);
mkdirSync(output, { recursive: true });
for (const [name, data] of Object.entries(JSON.parse(found[0]))) {
  writeFileSync(new URL(name, output), Buffer.from(data, 'base64'));
  console.log(`assets/${name}`);
}
rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
