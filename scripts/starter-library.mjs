// Builds the starter library, a backup file to add with Settings > Back up and restore > Merge.
// Each file in starter/songs has "name: value" lines, a blank line, then the words with [chords] inside.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

// Node runs the app's own TypeScript, so the songs are read and checked exactly as in the app.
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? new URL(`src/${specifier.slice(2)}`, root) : specifier.startsWith('.') ? new URL(specifier, context.parentURL) : null;
    const file = base && new URL(`${base.href}.ts`);
    if (!file || !existsSync(file)) return next(specifier, context);
    return { ...next(file.href, context), format: 'module-typescript' };
  },
});
const { importText } = await import('@/song/import-text');
const { createSong, EMPTY_FORM, readDetails } = await import('@/song/details');
const { readBackup, writeBackup } = await import('@/backup/format');

// Fixed dates and IDs, so that merging a newer starter file doesn't add songs that didn't change.
const DATE = '2026-12-26T00:00:00.000Z';
const FIELDS = { title: 'title', artist: 'artist', key: 'key', bpm: 'bpm', time: 'timeSignature', capo: 'capo', link: 'links', note: 'notes' };

function uuid(text) {
  const hex = createHash('sha256').update(text).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function readSource(name) {
  const text = readFileSync(new URL(`starter/songs/${name}`, root), 'utf8').replace(/\r\n/g, '\n');
  const [head, ...rest] = text.split('\n\n');
  const form = { ...EMPTY_FORM };
  for (const line of head.split('\n')) {
    const [, label, value] = /^(\w+): (.+)$/.exec(line) ?? [];
    const field = FIELDS[label];
    if (!field) throw new Error(`${name}: can't read "${line}"`);
    if (field === 'capo') form.capo = Number(value);
    else form[field] = field === 'links' || field === 'notes' ? [form[field], value].filter(Boolean).join('\n') : value;
  }
  const read = readDetails(form, 'english');
  if ('problems' in read) throw new Error(`${name}: ${JSON.stringify(read.problems)}`);

  const body = rest.join('\n\n');
  let count = 0;
  const { sections } = importText(body, { naming: 'english', newId: () => uuid(`${name}#${count++}`) });
  const lines = sections.flatMap((section) => section.blocks);
  const chords = lines.flatMap((line) => line.chords);
  const inSource = body.split('\n').filter((line) => !/^\[[^\]]*\]$/.test(line)).join('\n').match(/\[[^\]]+\]/g) ?? [];
  if (chords.length !== inSource.length || chords.some(({ chord }) => 'text' in chord)) throw new Error(`${name}: a chord was not read`);
  if (lines.some((line) => /[[\]]/.test(line.text))) throw new Error(`${name}: a bracket is left in the words`);
  if (sections.some((section) => !section.label)) throw new Error(`${name}: a section has no name`);
  return { updatedAt: DATE, view: { transpose: 0, fontSize: 20 }, song: createSong(uuid(name), read.details, sections) };
}

const names = readdirSync(new URL('starter/songs/', root)).filter((name) => name.endsWith('.txt')).sort();
const songs = names.map(readSource);
const file = writeBackup({ createdAt: DATE, settings: { chordNaming: 'english', theme: 'dark' }, songs });

const check = readBackup(file);
if (check.status !== 'ok' || check.damaged.length > 0 || check.backup.songs.length !== songs.length) {
  throw new Error(`The file doesn't pass the app's own check: ${JSON.stringify(check.damaged ?? check)}`);
}
const output = new URL('starter/chordflow-starter-library.json', root);
writeFileSync(output, file);
console.log(`${songs.length} songs written to ${fileURLToPath(output)}`);
