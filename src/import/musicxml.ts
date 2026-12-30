// Reads MusicXML. See "Music files" in PLAN.md.
import { transposeKey } from '@/music/transpose';
import { ticksPerMeasure, TICKS_PER_QUARTER, type TimeSignature } from '@/song/schema';

import { count, FileProblem, MAJOR, MINOR, MOST_BARS, SPEED_CHANGES, type Score, type ScoreBar, type ScoreNote, type ScorePart } from './score';
import { readXml, type XmlNode } from './xml';

const WHOLE = TICKS_PER_QUARTER * 4;
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** How long the notes of a metronome mark are. */
const LENGTHS: Record<string, number> = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 };

/** A note of one bar. The times count from the beginning of the bar. */
type BarNote = { start: number; end: number; midi: number; staff: number; tieFrom: boolean; tieOn: boolean };
type FileBar = {
  timeSignature: TimeSignature;
  /** What is really in it, in ticks. */
  length: number;
  label: string | null;
  forward: boolean;
  /** How often the part before is played, or null when it doesn't go back. */
  backward: number | null;
  /** The numbers of the ending that this bar belongs to. */
  endings: number[] | null;
  /** The notes of each part of the file. */
  notes: Map<string, BarNote[]>;
};

/** What a part of the file has at the moment. */
type Reading = { divisions: number; transpose: Map<number, number>; staves: number; endings: number[] | null };

const keyOf = (node: XmlNode): string | null => {
  const fifths = node.number('fifths');
  if (fifths === null) return null;
  return (node.value('mode') === 'minor' ? MINOR : MAJOR)[fifths + 7] ?? null;
};

function timeOf(node: XmlNode): TimeSignature | null {
  const [beats, units] = [node.all('beats'), node.all('beat-type')].map((all) => all.map(({ text }) => text.trim()));
  const unit = Math.max(...(units ?? []).map(Number));
  if (![1, 2, 4, 8, 16].includes(unit)) return null;
  // Such as 3+2 over 8, or 2/4 and 3/8 together.
  const sum = (beats ?? []).reduce((all, one, i) => all + (one.split('+').reduce((part, number) => part + Number(number), 0) * unit) / Number(units?.[i] ?? unit), 0);
  return Number.isInteger(sum) && sum >= 1 && sum <= 32 ? { beats: sum, unit: unit as TimeSignature['unit'] } : null;
}

/** Such as "1, 2" or "1-3". */
function endingNumbers(text: string): number[] {
  return text.split(',').flatMap((part) => {
    const [from = NaN, to = from] = part.split('-').map(Number);
    return from >= 1 && to >= from && to < 100 ? Array.from({ length: to - from + 1 }, (_, i) => from + i) : [];
  });
}

/** The bars in the order in which they are played. */
function playedOrder(bars: readonly FileBar[]): number[] {
  const order: number[] = [];
  let [start, pass] = [0, 1];
  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    if (!bar) break;
    if (bar.forward && i !== start) [start, pass] = [i, 1];
    if (bar.endings && !bar.endings.includes(pass)) continue;
    order.push(i);
    if (order.length > MOST_BARS) throw new FileProblem(`The file has more than ${MOST_BARS.toLocaleString('en')} bars.`);
    const next = bars[i + 1];
    if (bar.backward !== null) {
      // With endings, there is another turn only when one of them is for it.
      let more = pass < bar.backward;
      if (bar.endings) {
        more = false;
        for (let k = start; k < bars.length; k++) {
          const { endings, forward } = bars[k] ?? { endings: null, forward: true };
          if (k > i && (!endings || forward)) break;
          if (endings?.includes(pass + 1)) more = true;
        }
      }
      if (more) {
        pass++;
        i = start - 1;
        continue;
      }
      [start, pass] = [i + 1, 1];
    } else if (bar.endings && !next?.endings) [start, pass] = [i + 1, 1];
  }
  return order;
}

/** The shortest time signature that a bar fits into. */
function signatureFor(length: number, { unit }: TimeSignature): TimeSignature | null {
  for (const smaller of [unit, 8, 16] as const) {
    if (smaller < unit) continue;
    const beats = Math.ceil(length / (WHOLE / smaller) - 1e-6);
    if (beats <= 32 && (smaller === 16 || Math.abs(beats * (WHOLE / smaller) - length) < 1)) return { beats, unit: smaller };
  }
  return null;
}

export function readMusicXml(text: string): Score {
  const found = { grace: 0, percussion: 0, words: 0, chords: 0, jumps: false, microtones: 0 };
  const head: Record<'title' | 'movement' | 'credit' | 'composer' | 'key', string | null> & { bpm: number | null } = { title: null, movement: null, credit: null, composer: null, key: null, bpm: null };
  const speeds = new Set<number>();
  const names = new Map<string, string>();
  const parts = new Map<string, Reading & { bars: number }>();
  const bars: FileBar[] = [];
  let root = '';
  let timeSignature: TimeSignature = { beats: 4, unit: 4 };

  const readTempo = (node: XmlNode) => {
    const found = (bpm: number) => {
      head.bpm ??= bpm;
      speeds.add(Math.round(bpm));
    };
    const sound = Number((node.name === 'sound' ? node : node.first('sound'))?.attributes.tempo);
    if (sound > 0) found(sound);
    else
      for (const { children } of node.all('direction-type'))
        for (const mark of children) {
          if (mark.name !== 'metronome') continue;
          const [unit, perMinute] = [LENGTHS[mark.value('beat-unit') ?? ''], parseFloat(mark.value('per-minute') ?? '')];
          if (unit && perMinute > 0) found(perMinute * unit * (mark.first('beat-unit-dot') ? 1.5 : 1));
        }
  };
  const readJump = (node: XmlNode) => {
    const sound = node.name === 'sound' ? node : node.first('sound');
    const isJump = ['dacapo', 'dalsegno', 'tocoda', 'fine'].some((name) => sound?.attributes[name] !== undefined);
    if (isJump) found.jumps = true;
  };

  const readBar = (measure: XmlNode, partId: string) => {
    const part = parts.get(partId) ?? { divisions: 1, transpose: new Map<number, number>(), staves: 1, endings: null, bars: 0 };
    parts.set(partId, part);
    const index = part.bars++;
    if (index >= MOST_BARS) throw new FileProblem(`The file has more than ${MOST_BARS.toLocaleString('en')} bars.`);
    const bar: FileBar = bars[index] ?? { timeSignature, length: 0, label: null, forward: false, backward: null, endings: null, notes: new Map() };
    bars[index] = bar;
    const notes: BarNote[] = [];
    bar.notes.set(partId, notes);
    let [now, last, end] = [0, 0, 0];
    const ticks = (node: XmlNode) => (Math.max(0, node.number('duration') ?? 0) * TICKS_PER_QUARTER) / part.divisions;

    for (const node of measure.children) {
      if (node.name === 'attributes') {
        part.divisions = node.number('divisions') || part.divisions;
        part.staves = node.number('staves') ?? part.staves;
        for (const one of node.all('transpose')) {
          const by = (one.number('chromatic') ?? 0) + 12 * (one.number('octave-change') ?? 0);
          const staff = Number(one.attributes.number);
          if (staff) part.transpose.set(staff, by);
          else for (let i = 1; i <= Math.max(part.staves, 1); i++) part.transpose.set(i, by);
        }
        const written = node.first('key');
        const own = written ? keyOf(written) : null;
        if (own) head.key ??= transposeKey(own, part.transpose.get(1) ?? 0);
        const time = node.first('time');
        const signature = time && timeOf(time);
        // A part that comes later in the file repeats what the first one said.
        if (signature) bar.timeSignature = signature;
      } else if (node.name === 'backup') now = Math.max(0, now - ticks(node));
      else if (node.name === 'forward') now += ticks(node);
      else if (node.name === 'note') {
        found.words += node.all('lyric').length > 0 ? 1 : 0;
        if (node.first('grace')) {
          found.grace++;
          continue;
        }
        const length = ticks(node);
        const start = node.first('chord') ? last : now;
        if (!node.first('chord')) now += length;
        last = start;
        if (node.first('cue') || node.first('rest')) {
          end = Math.max(end, now);
          continue;
        }
        const pitch = node.first('pitch');
        const step = STEPS[pitch?.value('step') ?? ''];
        if (!pitch || step === undefined) {
          if (node.first('unpitched')) found.percussion++;
          end = Math.max(end, now);
          continue;
        }
        const staff = node.number('staff') ?? 1;
        const alter = pitch.number('alter') ?? 0;
        if (!Number.isInteger(alter)) found.microtones++;
        const midi = 12 * ((pitch.number('octave') ?? 4) + 1) + step + Math.round(alter) + (part.transpose.get(staff) ?? 0);
        const ties = node.all('tie').map(({ attributes }) => attributes.type);
        if (midi >= 0 && midi <= 127 && length > 0) notes.push({ start, end: start + length, midi, staff, tieFrom: ties.includes('stop'), tieOn: ties.includes('start') });
      } else if (node.name === 'harmony') found.chords++;
      else if (node.name === 'direction' || node.name === 'sound') {
        readTempo(node);
        readJump(node);
        for (const { children } of node.all('direction-type')) {
          const rehearsal = children.find(({ name }) => name === 'rehearsal')?.text.trim();
          if (rehearsal) bar.label ??= rehearsal.replace(/\s+/g, ' ');
        }
      } else if (node.name === 'barline') {
        const ending = node.first('ending');
        if (ending?.attributes.type === 'start') part.endings = endingNumbers(ending.attributes.number ?? '');
        // Repeats stand in every part. Once is enough.
        if (part.endings && part.endings.length > 0) bar.endings = part.endings;
        if (ending && ending.attributes.type !== 'start') part.endings = null;
        const repeat = node.first('repeat');
        if (repeat?.attributes.direction === 'forward') bar.forward = true;
        if (repeat?.attributes.direction === 'backward') bar.backward = Math.max(2, Math.min(20, Number(repeat.attributes.times) || 2));
      }
      end = Math.max(end, now);
    }
    if (part.endings && part.endings.length > 0) bar.endings = part.endings;
    bar.length = Math.max(bar.length, end);
    timeSignature = bar.timeSignature;
  };

  readXml(text, (node, around) => {
    const parent = around.at(-1);
    root ||= around[0]?.name ?? node.name;
    if (node.name === 'score-part') names.set(node.attributes.id ?? '', node.value('part-name') ?? '');
    else if (node.name === 'work') head.title = node.value('work-title');
    else if (node.name === 'movement-title') head.movement = node.text.trim() || null;
    else if (node.name === 'credit' && node.value('credit-type') === 'title') head.credit ??= node.value('credit-words');
    else if (node.name === 'creator' && node.attributes.type === 'composer') head.composer ??= node.text.trim() || null;
    else if (node.name === 'measure' && parent?.name === 'part') {
      readBar(node, parent.attributes.id ?? '');
      return true;
    } else if (node.name === 'part' && parent?.name === 'measure') {
      readBar(node, node.attributes.id ?? '');
      return true;
    } else if (node.name === 'part') {
      // The next part has its own time signatures, which are the same.
      timeSignature = { beats: 4, unit: 4 };
      return true;
    }
    return false;
  });
  if (root !== 'score-partwise' && root !== 'score-timewise') throw new FileProblem('This is an XML file, but not MusicXML.');

  const notes: string[] = [];
  const order = playedOrder(bars);
  if (order.length > bars.length) notes.push(`Repeats are written out: ${count(bars.length, 'bar')} in the file became ${order.length.toLocaleString('en')}.`);
  if (found.jumps) notes.push('Jumps such as D.C., D.S. or Coda are not followed.');

  // Short bars that belong together, such as the two halves of a bar around a repeat, become one.
  type Played = { bar: ScoreBar; offset: number; source: FileBar }[];
  const full = ({ timeSignature: signature }: FileBar) => ticksPerMeasure(signature);
  const groups: Played[] = [];
  let changed = 0;
  let lastSource = -1;
  for (const index of order) {
    const source = bars[index];
    if (!source) continue;
    // A name belongs to the first time that its bar is played.
    const label = index > lastSource ? source.label : null;
    lastSource = Math.max(lastSource, index);
    const length = source.length || full(source);
    const before = groups.at(-1);
    const filled = before?.reduce((sum, one) => sum + one.source.length, 0) ?? 0;
    const same = before?.[0] && full(before[0].source) === full(source);
    if (before && same && label === null && groups.length > 1 && filled > 0 && filled < full(source) - 1 && Math.abs(filled + length - full(source)) < 1) {
      before.push({ bar: before[0]?.bar ?? { timeSignature, label }, offset: filled, source });
      continue;
    }
    let signature = source.timeSignature;
    if (length > full(source) + 1) {
      const longer = signatureFor(length, signature);
      if (!longer) throw new FileProblem(`Bar ${index + 1} is too long.`);
      signature = longer;
      changed++;
    }
    const upbeat = groups.length === 0 && length < full(source) - 1;
    groups.push([{ bar: { timeSignature: signature, label }, offset: upbeat ? full(source) - length : 0, source }]);
  }
  if (changed > 0) notes.push(`${count(changed, 'bar')} ${changed === 1 ? 'is' : 'are'} longer than ${changed === 1 ? 'its' : 'their'} time signature, and got one of ${changed === 1 ? 'its' : 'their'} own.`);

  const staves = new Map<string, ScorePart>();
  /** The tied notes that still sound, by their part and key. */
  const tied = new Map<string, ScoreNote>();
  let time = 0;
  for (const group of groups) {
    for (const { offset, source } of group)
      for (const [partId, own] of source.notes)
        for (const { start, end, midi, staff, tieFrom, tieOn } of own.toSorted((a, b) => a.start - b.start)) {
          const id = `${partId} ${staff}`;
          const name = names.get(partId) || 'Unnamed part';
          const part = staves.get(id) ?? { id, name, instrument: partId, notes: [] };
          staves.set(id, part);
          const [from, until] = [Math.round(time + offset + start), Math.round(time + offset + end)];
          // A tie can lead to the other staff.
          const line = `${partId} ${midi}`;
          const before = tied.get(line);
          tied.delete(line);
          const goesOn = tieFrom && before && Math.abs(before.end - from) <= 1;
          const note = goesOn ? before : { start: from, end: Math.max(from + 1, until), midi };
          if (goesOn) note.end = Math.max(from + 1, until);
          else part.notes.push(note);
          if (tieOn) tied.set(line, note);
        }
    time += ticksPerMeasure(group[0]?.bar.timeSignature ?? timeSignature);
  }

  if (speeds.size > 1) notes.push(SPEED_CHANGES);
  if (found.grace > 0) notes.push(`Left out: ${count(found.grace, 'grace note')}.`);
  if (found.percussion > 0) notes.push(`Left out: ${count(found.percussion, 'percussion note')}.`);
  if (found.words > 0) notes.push(`Left out: the words at ${count(found.words, 'note')}.`);
  if (found.chords > 0) notes.push(`Left out: ${count(found.chords, 'chord name')}.`);
  if (found.microtones > 0) notes.push(`${count(found.microtones, 'note')} between two keys of the piano ${found.microtones === 1 ? 'was' : 'were'} moved to the nearest one.`);

  // Upper staves first, and staves of one instrument named after their place.
  const fileOrder = [...names.keys()];
  const sorted = [...staves.values()].sort((a, b) => fileOrder.indexOf(a.instrument) - fileOrder.indexOf(b.instrument) || Number(a.id.split(' ').at(-1)) - Number(b.id.split(' ').at(-1)));
  const named = sorted.map((part): ScorePart => {
    const same = sorted.filter(({ instrument }) => instrument === part.instrument);
    if (same.length === 1) return part;
    const place = same.length === 2 ? (same[0] === part ? 'upper staff' : 'lower staff') : `staff ${same.indexOf(part) + 1}`;
    return { ...part, name: `${part.name}, ${place}` };
  });
  const { title, movement, credit, composer, key, bpm } = head;
  return { title: title ?? movement ?? credit, composer, key, bpm, bars: groups.flatMap(([first]) => (first ? [first.bar] : [])), parts: named, notes };
}
