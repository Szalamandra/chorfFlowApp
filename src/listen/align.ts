// Finds when the lines of a song are sung. See "Recordings: finding the lines" in PLAN.md.

/** What the word model heard: the logarithm of how likely each letter is, for each frame. Letter 0 means "nothing new". */
export type Letters = { frames: number; letters: number; values: Float32Array };

/** A line of the song. Each word is a list of letters, by their numbers in the word model. */
export type SungLine = { words: readonly (readonly number[])[]; startsSection: boolean };

/** One time that a line is sung. It has a frame for each letter: the one where the letter begins. */
export type SungPass = { line: number; words: number[][]; end: number };

/** How the app listens. The costs are logarithms, like the values of the letters. */
export type Ear = {
  /** The least that a letter gets, however unlikely it is. */
  floor: number;
  /** What a frame costs where something is sung that isn't in the words. A pause costs 1. */
  other: number;
  /** Neighbouring frames are taken together when a pause is at least this likely in all of them. */
  still: number;
  /** What each letter that is sung gains, because chance alone would seldom put it there. */
  gain: number;
  /** For going to another section that was already sung, and to an earlier line of the same section. */
  back: number;
  again: number;
  /** For each jump over lines that aren't sung. */
  skip: number;
};

export const EAR: Ear = { floor: 0.05, other: -1, still: 0.995, gain: 2.2, back: 16, again: 45, skip: 45 };

/** The separator between two words in the word model. */
const GAP = 1;

/** Makes letters that are sung count more than the pauses between them, of which the model hears far more. */
function weigh({ frames, letters, values }: Letters, { floor }: Ear): Float32Array {
  const out = new Float32Array(values.length);
  for (let row = 0; row < frames * letters; row += letters) {
    let all = 0;
    for (let k = 1; k < letters; k++) all += Math.exp(values[row + k]!);
    const rest = Math.exp(values[row]!);
    const sung = 0.25 * Math.log(Math.max(1 - rest, 1e-7));
    for (let k = 1; k < letters; k++) out[row + k] = Math.log((Math.exp(values[row + k]!) / Math.max(all, 1e-9)) * (1 - floor) + floor / (letters - 1)) + sung;
    out[row] = Math.log(Math.max(rest, 1e-4)) - 1;
  }
  return out;
}

const [OTHER, REST, SPACE, LETTER] = [0, 1, 2, 3];

/** The song as a chain: a pause, the letters of a line with a rest before each of them, a pause, the next line … */
function chain(lines: readonly SungLine[]) {
  const kinds = [OTHER];
  const letters = [0];
  /** Where each line begins, and the pauses. Pause 0 is before the first line. */
  const firsts: number[] = [];
  const pauses = [0];
  const places: { line: number; word: number; letter: number }[] = [{ line: -1, word: -1, letter: -1 }];
  lines.forEach(({ words }, line) => {
    firsts.push(kinds.length);
    words.forEach((word, w) =>
      word.forEach((letter, i) => {
        if (i > 0 || w > 0) {
          kinds.push(i === 0 ? SPACE : REST);
          letters.push(0);
          places.push({ line, word: w, letter: -1 });
        }
        kinds.push(LETTER);
        letters.push(letter);
        places.push({ line, word: w, letter: i });
      }),
    );
    pauses.push(kinds.length);
    kinds.push(OTHER);
    letters.push(0);
    places.push({ line, word: -1, letter: -1 });
  });
  return { kinds: Uint8Array.from(kinds), letters: Uint8Array.from(letters), firsts, pauses, places };
}

/** The first frame of each step. A step is one frame, or a pause of up to half a second. */
function steps({ frames, letters, values }: Letters, still: number): number[] {
  const least = Math.log(still);
  const firsts: number[] = [];
  let calm = false;
  for (let t = 0; t < frames; t++) {
    const isCalm = values[t * letters]! >= least;
    if (!isCalm || !calm || t - firsts.at(-1)! >= 25) firsts.push(t);
    calm = isCalm;
  }
  return firsts;
}

/**
 * The best way through the song, as a list of the lines that are sung, in the order of their times. Every line needs
 * a letter. `pause` is called again and again, so that the page can go on working.
 */
export async function align(heard: Letters, lines: readonly SungLine[], ear: Ear = EAR, pause: (share: number) => Promise<void> | void = () => {}): Promise<SungPass[]> {
  const { frames, letters: row } = heard;
  const all = lines.length;
  if (all === 0 || frames === 0) return [];
  const values = weigh(heard, ear);
  const times = steps(heard, ear.still);
  const { kinds, letters, firsts, pauses, places } = chain(lines);
  const count = kinds.length;
  /** The number of the line that begins at a place, or -1. */
  const begins = new Int16Array(count).fill(-1);
  firsts.forEach((state, line) => (begins[state] = line));
  /** 1 where the rest before a letter can be left out. The same letter twice needs it. */
  const quick = Uint8Array.from(kinds, (kind, s) => (kind === LETTER && begins[s]! < 0 && letters[s] !== letters[s - 2] ? 1 : 0));
  const sectionOf: number[] = [];
  lines.forEach(({ startsSection }, line) => sectionOf.push(startsSection || line === 0 ? line : sectionOf[line - 1]!));
  const endsSection = lines.map((_, line) => line === all - 1 || sectionOf[line + 1] === line + 1);

  let before = new Float64Array(count).fill(-Infinity);
  let now = new Float64Array(count);
  before[0] = 0;
  /** For the way to each place: the last line that it has sung so far. */
  let farBefore = new Int16Array(count).fill(-1);
  let farNow = new Int16Array(count);
  /** How each place was reached: 0 stays, 1 and 2 come from that many places before, and 3 is a line that begins. */
  const back = new Uint8Array(times.length * count);
  /** For a line that begins: the pause before it. */
  const origins = new Uint16Array(times.length * all);
  const enter = new Float64Array(all);

  /** Which pause each line would best be reached from. Pause i is the one before line i. */
  const findEntries = (t: number) => {
    const at = t * all;
    const offer = (to: number, from: number, score: number) => {
      if (score <= enter[to]!) return;
      enter[to] = score;
      origins[at + to] = from;
    };
    enter.fill(-Infinity);
    let [end, middle, any] = [-1, -1, -1];
    const score = (i: number) => (i < 0 ? -Infinity : before[pauses[i]!]!);
    for (let i = 0; i <= all; i++) {
      const own = score(i);
      if (own === -Infinity) continue;
      const far = farBefore[pauses[i]!]!;
      if (i < all) offer(i, i, own);
      // After a repeat, the song goes on where it had got to.
      if (far + 1 < all) offer(far + 1, i, own - ear.back / 2);
      if (far + 2 < all) offer(far + 2, i, own - ear.skip);
      if (i === 0) continue;
      if (endsSection[i - 1] && own > score(end)) end = i;
      if (own > score(middle)) middle = i;
      // Back to an earlier line of the same section.
      for (let to = sectionOf[i - 1]!; to < i; to++) offer(to, i, own - ear.again);
    }
    for (let to = 0; to < all; to++) {
      // Leaving out more than one line costs the same as leaving out one.
      if (any >= 0) offer(to, any, score(any) - ear.skip);
      if (to > 0 && farBefore[pauses[to - 1]!]! + 1 < to && score(to - 1) > score(any)) any = to - 1;
      if (sectionOf[to] !== to) continue;
      if (end >= 0) offer(to, end, score(end) - ear.back);
      if (middle >= 0) offer(to, middle, score(middle) - ear.back - ear.again);
    }
  };

  for (let t = 0; t < times.length; t++) {
    if (t % 20 === 0) await pause(t / times.length);
    findEntries(t);
    const at = times[t]! * row;
    const length = (times[t + 1] ?? frames) - times[t]!;
    const rest = values[at]! * length;
    const costs = [Math.max(values[at]!, ear.other) * length, rest, Math.max(values[at]!, values[at + GAP]!) * length];
    const steppedFrom = t * count;
    for (let s = 0; s < count; s++) {
      let score = before[s]!;
      let how = 0;
      const line = begins[s]!;
      if (line >= 0) {
        if (enter[line]! + ear.gain > score) [score, how] = [enter[line]! + ear.gain, 3];
      } else if (s > 0) {
        const gain = kinds[s] === LETTER ? ear.gain : 0;
        if (before[s - 1]! + gain > score) [score, how] = [before[s - 1]! + gain, 1];
        if (quick[s] === 1 && before[s - 2]! + gain > score) [score, how] = [before[s - 2]! + gain, 2];
      }
      now[s] = score + (kinds[s] === LETTER ? values[at + letters[s]!]! * length : costs[kinds[s]!]!);
      farNow[s] = how === 3 ? Math.max(line, farBefore[pauses[origins[t * all + line]!]!]!) : farBefore[s - how]!;
      back[steppedFrom + s] = how;
    }
    [before, now] = [now, before];
    [farBefore, farNow] = [farNow, farBefore];
  }

  // The song can end after any line. Leaving out the last ones costs as much as any other lines.
  let state = 0;
  let most = -Infinity;
  for (const place of pauses.flatMap((s) => (s > 0 ? [s - 1, s] : [s]))) {
    const score = before[place]! - (farBefore[place] === all - 1 ? 0 : ear.skip);
    if (score > most) [state, most] = [place, score];
  }

  const passes: SungPass[] = [];
  let pass: SungPass | undefined;
  for (let t = times.length - 1; t >= 0; t--) {
    const { line, word, letter } = places[state]!;
    if (letter >= 0) {
      if (!pass) {
        pass = { line, words: lines[line]!.words.map((letters) => letters.map(() => times[t]!)), end: times[t + 1] ?? frames };
        passes.push(pass);
      }
      pass.words[word]![letter] = times[t]!;
    }
    const how = back[t * count + state]!;
    if (how === 3) {
      state = pauses[origins[t * all + line]!]!;
      pass = undefined;
    } else state -= how;
  }
  return passes.reverse();
}
