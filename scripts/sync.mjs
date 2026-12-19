// Reads the public Google Drive folder named in settings.json and writes images.json.
// Each subfolder becomes a category; images in deeper folders join their top subfolder.
// No API key: it reads Drive's public "embedded folder view" page.
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('..', import.meta.url);
const settings = JSON.parse(await readFile(new URL('settings.json', root), 'utf8'));

async function listFolder(id) {
  const res = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`);
  if (!res.ok) throw new Error(`Drive folder ${id}: HTTP ${res.status}`);
  const html = await res.text();
  const entries = [];
  const parts = html.split('<div class="flip-entry" id="entry-').slice(1);
  for (const part of parts) {
    const entryId = part.slice(0, part.indexOf('"'));
    const title = decode((part.match(/flip-entry-title">([^<]*)/) || [])[1] || '');
    const isFolder = part.includes('/drive/folders/');
    const isImage = /type\/image\//.test(part) || /\.(jpe?g|png|webp|heic|gif)$/i.test(title);
    entries.push({ id: entryId, title, isFolder, isImage });
  }
  return entries;
}

function decode(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

async function collectImages(id, depth = 0) {
  if (depth > 4) return [];
  const out = [];
  for (const e of await listFolder(id)) {
    if (e.isFolder) out.push(...(await collectImages(e.id, depth + 1)));
    else if (e.isImage) out.push({ id: e.id, name: e.title });
  }
  return out;
}

// Newest first: WhatsApp names carry a date (IMG-20250126-...), others sort by name.
function sortKey(name) {
  const m = name.match(/(20\d{6})/);
  return (m ? m[1] : '00000000') + name;
}

const categories = [];
const loose = [];
for (const e of await listFolder(settings.driveFolderId)) {
  if (e.isFolder) {
    const images = await collectImages(e.id, 1);
    // Plain code-point order: localeCompare differs between Windows and the Linux runner.
    images.sort((a, b) => { const x = sortKey(a.name), y = sortKey(b.name); return x < y ? 1 : x > y ? -1 : 0; });
    if (images.length) categories.push({ name: e.title, images: images.map((i) => i.id) });
  } else if (e.isImage) {
    loose.push(e.id);
  }
}
if (loose.length) categories.push({ name: 'עוד', images: loose });

const total = categories.reduce((n, c) => n + c.images.length, 0);
if (total === 0) throw new Error('No images found: is the Drive folder still shared publicly?');

await writeFile(new URL('images.json', root), JSON.stringify({ categories }, null, 1) + '\n');
console.log(`images.json: ${total} images in ${categories.length} categories (${categories.map((c) => `${c.name} ${c.images.length}`).join(', ')})`);
