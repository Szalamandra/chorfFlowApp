import { renameSection } from '@/song/edit';
import { change, redo, startHistory, undo } from '@/song/history';
import { createOpenSong } from '@/song/open-song';
import { instrumentalSample, lyricsSample } from '@/song/samples';
import type { SongDoc } from '@/song/schema';

describe('history', () => {
  const start = startHistory(0);

  test('every change is one step, and undo and redo walk them', () => {
    const two = change(change(start, 1), 2);
    expect(two).toMatchObject({ past: [0, 1], present: 2, future: [] });
    expect(undo(two).present).toBe(1);
    expect(undo(undo(two)).present).toBe(0);
    expect(redo(undo(two)).present).toBe(2);
  });

  test('nothing to do returns the same object', () => {
    expect(undo(start)).toBe(start);
    expect(redo(start)).toBe(start);
  });

  test('a change that leaves it as it was is not a step', () => {
    expect(change(start, 0).past).toEqual([]);
  });

  test('a new change clears what could be redone', () => {
    expect(change(undo(change(start, 1)), 5)).toMatchObject({ past: [0], present: 5, future: [] });
  });

  test('the same group is one step until something else changes', () => {
    const typed = change(change(start, 1, 'a'), 2, 'a');
    expect(typed.past).toEqual([0]);
    expect(change(change(typed, 3, 'b'), 4, 'a').past).toEqual([0, 2, 3]);
    expect(change(change(typed, 3), 4, 'a').past).toEqual([0, 2, 3]);
  });

  test('undo and redo end a group', () => {
    const again = redo(undo(change(start, 1, 'a')));
    expect(change(again, 2, 'a').past).toEqual([0, 1]);
  });

  test('the last 100 steps are kept', () => {
    let history = start;
    for (let n = 1; n <= 150; n += 1) history = change(history, n);
    expect(history.past).toHaveLength(100);
    expect(history.past[0]).toBe(50);
  });
});

describe('open song and autosave', () => {
  const rename = (label: string) => (song: SongDoc) => renameSection(song, 's1', label);
  const label = (song: SongDoc | undefined) => song?.sections[0]?.label;

  function setup() {
    const saved: SongDoc[] = [];
    const state = { fail: false };
    const open = createOpenSong(async (song) => {
      if (state.fail) throw new Error('disk full');
      saved.push(song);
    });
    open.open(lyricsSample);
    const history = () => open.store.getState().history;
    const problem = () => open.store.getState().problem;
    return { ...open, saved, state, history, problem };
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const wait = (ms: number) => jest.advanceTimersByTimeAsync(ms);

  test('saves 500 ms after the last change', async () => {
    const s = setup();
    s.change(rename('a'));
    await wait(400);
    s.change(rename('ab'));
    await wait(499);
    expect(s.saved).toHaveLength(0);
    await wait(1);
    expect(s.saved.map(label)).toEqual(['ab']);
  });

  test('saves at least every 2000 ms during constant changes', async () => {
    const s = setup();
    for (let n = 1; n <= 20; n += 1) {
      s.change(rename(`${n}`));
      await wait(300);
      if (n * 300 >= 2100) expect(s.saved.length).toBeGreaterThanOrEqual(Math.floor((n * 300) / 2100));
    }
  });

  test('flush saves at once, and only once', async () => {
    const s = setup();
    s.change(rename('a'));
    await s.flush();
    expect(s.saved.map(label)).toEqual(['a']);
    await wait(5000);
    await s.flush();
    expect(s.saved).toHaveLength(1);
  });

  test('nothing is saved when nothing changed', async () => {
    const s = setup();
    s.change((song) => song);
    s.undo();
    await wait(5000);
    await s.flush();
    expect(s.saved).toHaveLength(0);
    expect(s.history()?.past).toHaveLength(0);
  });

  test('undo and redo are saved', async () => {
    const s = setup();
    s.change(rename('a'));
    await wait(500);
    s.undo();
    await wait(500);
    s.redo();
    await wait(500);
    expect(s.saved.map(label)).toEqual(['a', 'Intro', 'a']);
  });

  test('changes of one group are one step', () => {
    const s = setup();
    s.change(rename('a'), 'name');
    s.change(rename('ab'), 'name');
    s.undo();
    expect(label(s.history()?.present)).toBe('Intro');
  });

  test.each(['flush', 'the next change'])('a failed save is reported and tried again on %s', async (how) => {
    const s = setup();
    s.state.fail = true;
    s.change(rename('a'));
    await expect(s.flush()).resolves.toBeUndefined();
    expect(typeof s.problem()).toBe('string');
    s.state.fail = false;
    if (how === 'flush') await s.flush();
    else {
      s.change(rename('b'));
      await wait(500);
    }
    expect(s.saved.map(label)).toEqual([how === 'flush' ? 'a' : 'b']);
    expect(s.problem()).toBeNull();
  });

  test('opening the same content keeps the history; other content starts a new one', () => {
    const s = setup();
    s.change(rename('a'));
    const present = s.history()?.present;
    s.open(JSON.parse(JSON.stringify(present)) as SongDoc);
    expect(s.history()?.past).toHaveLength(1);
    s.open(lyricsSample);
    expect(s.history()).toMatchObject({ past: [], future: [], present: lyricsSample });
  });

  test('opening another song first saves the unsaved one', async () => {
    const s = setup();
    s.change(rename('a'));
    s.open(instrumentalSample);
    await wait(0);
    expect(s.saved.map((song) => [song.id, label(song)])).toEqual([[lyricsSample.id, 'a']]);
    await wait(5000);
    expect(s.saved).toHaveLength(1);
    expect(s.history()?.present).toEqual(instrumentalSample);
  });
});
