// The song details form: reading what was typed, and making or changing songs with it.
import { formatKey, parseKey, type ChordNaming } from '@/music/chord';

import { SCHEMA_VERSION, songSchema, type SongDoc } from './schema';

/** What the form holds: text, as typed. */
export type DetailsForm = {
  kind: SongDoc['meta']['kind'];
  title: string;
  artist: string;
  key: string;
  bpm: string;
  timeSignature: string;
  capo: number;
  /** One link per line. */
  links: string;
  notes: string;
};

export type Details = SongDoc['meta'];
export type DetailsProblems = Partial<Record<keyof DetailsForm, string>>;

export const EMPTY_FORM: DetailsForm = {
  kind: 'lyrics',
  title: '',
  artist: '',
  key: '',
  bpm: '',
  timeSignature: '4/4',
  capo: 0,
  links: '',
  notes: '',
};

export function detailsForm(meta: SongDoc['meta'], naming: ChordNaming): DetailsForm {
  return {
    kind: meta.kind,
    title: meta.title,
    artist: meta.artist ?? '',
    key: meta.key ? formatKey(meta.key, naming) : '',
    bpm: meta.bpm === undefined ? '' : String(meta.bpm),
    timeSignature: `${meta.timeSignature.beats}/${meta.timeSignature.unit}`,
    capo: meta.capo,
    links: meta.links.join('\n'),
    notes: meta.notes,
  };
}

/** Checks the form. Problems are given per field, so each can be shown where it belongs. */
export function readDetails(form: DetailsForm, naming: ChordNaming): { details: Details } | { problems: DetailsProblems } {
  const problems: DetailsProblems = {};
  const title = form.title.normalize('NFC').trim();
  if (!title) problems.title = 'Give the song a title.';

  const key = form.key.trim() ? parseKey(form.key, naming) : undefined;
  if (key === null) problems.key = `Type a key such as ${naming === 'english' ? 'Am, Bb or F#m' : 'Am, B or Hm'}, or leave it empty.`;

  const bpmText = form.bpm.trim().replace(',', '.');
  const bpm = /^\d+(\.\d+)?$/.test(bpmText) ? Number(bpmText) : NaN;
  if (bpmText && !(bpm >= 20 && bpm <= 400)) problems.bpm = 'Type a number from 20 to 400, or leave it empty.';

  const [, beats, unit] = /^\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*$/.exec(form.timeSignature) ?? [];
  const timeSignature = songSchema.shape.meta.shape.timeSignature.safeParse({ beats: Number(beats), unit: Number(unit) });
  if (!timeSignature.success) problems.timeSignature = 'Type it like 4/4, 3/4 or 6/8.';

  if (Object.keys(problems).length > 0 || !timeSignature.success) return { problems };
  const artist = form.artist.normalize('NFC').trim();
  return {
    details: {
      kind: form.kind,
      title,
      ...(artist && { artist }),
      ...(key && { key }),
      ...(bpmText && { bpm }),
      timeSignature: timeSignature.data,
      capo: form.capo,
      links: form.links.split(/\r\n|\r|\n/).map((link) => link.trim()).filter(Boolean),
      notes: form.notes.normalize('NFC').trim(),
    },
  };
}

export function createSong(id: string, details: Details, sections: SongDoc['sections']): SongDoc {
  return { schemaVersion: SCHEMA_VERSION, id, meta: details, sections };
}

/** Changes only the details. The words, chords and notes stay as they are. */
export function applyDetails(song: SongDoc, details: Details): SongDoc {
  return { ...song, meta: details };
}

export function duplicateSong(song: SongDoc, id: string): SongDoc {
  return { ...song, id, meta: { ...song.meta, title: `${song.meta.title} (copy)` } };
}
