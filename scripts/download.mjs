// Downloads every photo in images.json from Drive into a folder, in two sizes:
//   <id>-s.jpg  (grid, 640px wide)   <id>-l.jpg  (full screen, 1800px wide)
// Photos already in the folder are skipped, so with a cache only new ones are fetched.
// Usage: node scripts/download.mjs <folder>
import { readFile, writeFile, mkdir, access, readdir, unlink } from 'node:fs/promises';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/download.mjs <folder>');
await mkdir(dir, { recursive: true });

const root = new URL('..', import.meta.url);
const { categories } = JSON.parse(await readFile(new URL('images.json', root), 'utf8'));
const ids = [...new Set(categories.flatMap((c) => c.images))];
const sizes = { s: 640, l: 1800 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (f) => access(f).then(() => true, () => false);

async function fetchImage(id, width) {
  const url = `https://lh3.googleusercontent.com/d/${id}=w${width}`;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await fetch(url);
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.startsWith('image/')) return Buffer.from(await res.arrayBuffer());
    await sleep(2000 * 2 ** attempt); // 429 from Google: back off and retry
  }
  throw new Error(`Could not download ${id} at ${width}px`);
}

let fetched = 0, failed = 0;
for (const id of ids) {
  for (const [suffix, width] of Object.entries(sizes)) {
    const file = path.join(dir, `${id}-${suffix}.jpg`);
    if (await exists(file)) continue;
    try {
      await writeFile(file, await fetchImage(id, width));
      fetched++;
      await sleep(250);
    } catch (e) {
      failed++;
      console.warn(e.message);
    }
  }
}

// Remove photos that were deleted from Drive.
const keep = new Set(ids.flatMap((id) => Object.keys(sizes).map((s) => `${id}-${s}.jpg`)));
let removed = 0;
for (const f of await readdir(dir)) {
  if (f.endsWith('.jpg') && !keep.has(f)) { await unlink(path.join(dir, f)); removed++; }
}

console.log(`photos: ${ids.length}, downloaded ${fetched} files, removed ${removed}, failed ${failed}`);
// A few failures are fine: the page falls back to loading those straight from Drive.
