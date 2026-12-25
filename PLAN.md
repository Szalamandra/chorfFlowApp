# ChordFlow build plan

ChordFlow is a private Android app for writing, practising and printing song sheets: lyrics with chords, guitar tabs and piano notes. It works offline and needs no account.

This plan replaces the earlier drafts in [docs/archive/](docs/archive/). Don't build from those. The rules that apply to every phase are in [CLAUDE.md](CLAUDE.md).

**Status:** no app code yet. Next step: Phase 0.

## Scope

**V1 includes**

- Lyrics with chords: create, edit, view, transpose
- Guitar and piano chord diagrams
- Practice mode with autoscroll
- Guitar tab editor and piano note editor
- PDF export
- Backup to a file, and restore

**V1 leaves out:** accounts, cloud sync, AI, audio, and any timing-based highlighting. See [After V1](#after-v1) and [Dropped](#dropped).

**Never included:** lyric scraping, stream ripping, DRM circumvention, and Spotify or YouTube downloads. Links to those sites are stored only as references.

## Song model

Each song is one document. Every screen and every PDF is a view of it, and hiding something in a view never deletes it.

The Zod schema is the source of truth, and the TypeScript types are derived from it. In TypeScript terms it describes:

```ts
type SongDoc = {
  schemaVersion: 1;
  id: string;                      // UUID
  meta: {
    title: string;
    artist?: string;
    kind: 'lyrics' | 'instrumental';
    key?: string;
    bpm?: number;
    timeSignature: { beats: number; unit: number };
    capo: number;                  // 0 = none
    links: string[];               // references only
    notes: string;
  };
  sections: Section[];
};

type Section = { id: string; label: string; blocks: Block[] };
type Block = LyricLine | TabBlock | PianoBlock;

type LyricLine = {
  type: 'lyric';
  id: string;
  text: string;
  chords: { id: string; at: number; chord: Chord }[];
};

type Chord =
  | { root: string; suffix: string; bass?: string }  // C#m7/G# = C#, m7, G#
  | { text: string };                                // anything else, e.g. N.C.

type TabBlock = {
  type: 'tab';
  id: string;
  timeSignature: { beats: number; unit: number };
  tuning: number[];                // MIDI pitch of each open string
  measures: {
    id: string;
    notes: { id: string; tick: number; durationTicks: number; string: number; fret: number }[];
  }[];
};

type PianoBlock = {
  type: 'piano';
  id: string;
  timeSignature: { beats: number; unit: number };
  measures: {
    id: string;
    notes: { id: string; tick: number; durationTicks: number; midi: number; hand: 'L' | 'R' }[];
  }[];
};
```

### Rules

**Chord position**
- `at` is a position in the line counted in visible characters (graphemes), from 0 to the length of the text. An accented letter counts as one.
- Text is normalised to Unicode NFC when it is entered.
- Chords with the same `at` are shown in array order. A chord-only line, such as an intro, has empty text and every chord at 0.

**Editing lyrics under chords**
- Chords before the edit stay where they are.
- Chords after the edit shift with the text.
- Chords inside deleted text move to the point of the edit. They are never deleted silently.

**Chords**
- Chords are stored in English spelling. German/Hungarian naming (H for B, B for B♭) is a display setting.
- An unknown suffix is kept as typed. The root and bass still transpose.
- `{ text }` chords are shown as typed and never transpose.
- Stored chords are the shapes as played. The capo is shown as information and doesn't change them.

**Transpose**
- Transpose is a view setting and never changes the stored song.
- It moves chords and piano notes. Tabs stay as written, and the app says so whenever a tab is visible.

**Timing**
- There are 480 ticks per quarter note. `tick` counts from the start of the measure.
- A note stays inside its measure in V1. A longer note is entered as two.
- A tab or piano block copies the song's time signature when it is created. Changing the song's setting later affects new blocks only.
- Octaves and note names are derived from `midi`, never stored.

## Storage and backup

**SQLite, three tables**

| Table | Contents |
|---|---|
| `songs` | `id`, `doc` (the song as JSON), `schema_version`, `revision`, `deleted_at`, plus copies of title, artist, kind, key, BPM and updated date for the library list |
| `song_view_prefs` | Per song: preset, visible layers, instrument, transpose, font size, scroll speed |
| `app_prefs` | Theme, chord naming, PDF defaults, date of the last export |

- The library columns are written from the document in the same statement that saves it, so they can't drift apart.
- `revision` goes up on every save. Deleting sets `deleted_at`. With UUIDs, that is enough to add sync later without a rewrite.
- A document is validated when it is loaded. An older `schemaVersion` is upgraded by a tested function. A song that fails validation is reported and left untouched, never overwritten.

**Open song**
- Zustand holds the open song and its undo history. Edits use Immer and produce a new document each time, so undo is a list of earlier documents.
- Autosave runs shortly after each change, and immediately when the app goes to the background.

**Backup**
- A backup is one versioned JSON file with all songs, view settings and app settings, sent through the Android share sheet.
- Restore checks the whole file first, shows what it contains, then offers **Merge** or **Replace**.
- Merge skips identical songs. If a song with the same ID differs, both versions are kept.
- A snapshot is saved inside the app before every restore, and the restore runs in one transaction.
- The app shows the date of the last export and reminds you when it is old. It can't know whether the file was actually kept, and says so.

## Phases

Finish each phase before starting the next. A phase is done when its tests pass and its check has been done on a real phone.

### Phase 0: Setup and risk checks

Resolve first:

- **Folder name.** The current path contains `í` (`chordíflowApp`). Android builds on Windows commonly fail on non-ASCII paths. The project needs to be in a folder with a plain name, such as `D:\projektek\chordflow`.
- **Java.** Android Studio's Java 25 is what this PC uses. Check it against the Gradle version that Expo SDK 58 uses. If the build rejects it, install the version React Native recommends.
- **Android SDK.** The NDK and command-line tools aren't installed. Add them if the build asks.

Build:

- An Expo SDK 58 project with TypeScript, Expo Router and `jest-expo`.
- A release APK installed on the phone, signed with your own key. Choose the Android package name now: changing it later creates a separate app without your songs.
- **The signing key stays out of git, with a copy kept off this PC.** Without it, an update means uninstalling the app, which deletes the songs.

Three throwaway prototypes, each answering one question:

1. **Wrapping:** do chords stay above the right syllable when a long accented line wraps at a large font size?
2. **PDF:** on Android, do embedded fonts, landscape, page-break control and page numbers work? Expo's docs don't cover page numbers. If they don't work, drop them.
3. **Touch grid:** can you place notes accurately with a thumb, and does the grid scroll smoothly?

**Done when** the APK runs on the phone and `docs/phase-0-results.md` records an answer to each question.

### Phase 1: Model and storage

- The schema, plus pure functions for chord shifting, transposing, chord parsing and line layout
- The SQLite tables, migrations and song repository
- Two original sample songs: one with lyrics, and one instrumental with tab and piano blocks. The instrumental is test data only until Phase 7, when it can be shown in the app.

**Done when** the logic tests pass, including accented text and chords at both ends of a line, and songs survive an app restart.

### Phase 2: Library, create and backup

- Library: title, artist, key, BPM and updated date, with search
- Create a song: title, artist, links, key, BPM, time signature, capo, notes and pasted lyrics. Blank lines in pasted lyrics start a new section.
- Duplicate, and delete with confirmation
- Backup and restore as described above
- Light and dark theme

New songs are lyrics songs until Phase 7, because an instrumental has nothing to edit before then.

**Done when** you can export, uninstall, reinstall and import, and get identical songs back.

### Phase 3: Viewer

- Lyrics with chords above the right syllable, and section labels
- Presets: Lyrics, Lyrics + Chords, Guitar, Piano, Custom
- A bottom sheet to show or hide song details, section labels, lyrics, chords and chord diagrams
- Transpose, font size, and a guitar/piano switch. Each song remembers its settings.
- Tap a chord for its diagram: a fretboard with fingers, open and muted strings, or a keyboard with note names
- Portrait and landscape

If there is no verified guitar shape for a chord, the app says so. It never invents a fingering.

**Done when** long accented lines wrap on the phone with every chord in place.

### Phase 4: Lyrics and chord editor

- Edit, add, delete and reorder lines and sections
- Tap a position to add a chord. Move, replace or delete existing ones.
- Undo, redo and autosave

**Done when** you can enter a full song on the phone, and force-closing the app loses at most the last moment of typing.

### Phase 5: Practice

- Large text, dark by default, using the layers chosen for the song
- Autoscroll with start, pause, reset, speed and an optional countdown
- A fixed reading guide on the screen. It marks where to read and doesn't claim to follow the music.
- The screen stays awake

**Done when** a full song scrolls smoothly from start to end without the screen turning off.

### Phase 6: PDF

- Export the current view, chosen content, or a preset
- Presets: Lyrics, Lyrics + Chords, Guitar practice sheet and Piano accompaniment (lyrics, chords and diagrams for that instrument)
- A4 or US Letter, portrait or landscape, font size, song details, section labels, and an optional page of chord diagrams
- Page numbers, if Phase 0 showed that they work
- Preview, then share or save

**Done when** a multi-page song prints with no chord separated from its lyric line, with the phone in airplane mode.

> **Milestone: from here the app is usable every day for lyrics and chords.**

### Phase 7: Guitar tab editor

- `StepGrid`: a touch grid of rows and time steps with a measure strip, step size (1/4, 1/8, 1/16), note length, selection, and undo. Here its rows are strings.
- Create instrumental songs, and filter the library by song type
- Add tab blocks to any song
- Tabs in the viewer (Guitar preset and layer list), in practice mode, and in a Guitar tab PDF preset with fixed-width alignment

Two notes on the same string can't overlap. A new note shortens the one before it.

**Done when** you can enter, edit, undo and print an 8-bar riff.

### Phase 8: Piano note editor

- The same `StepGrid` with pitches as rows, plus a left/right hand choice
- Piano notes and note names in the viewer (Notes preset and layer list) and in practice mode
- PDF presets: Piano notes and Full arrangement

Notes are shown on a labelled grid, not as sheet music.

**Done when** you can enter, edit, undo and print an 8-bar part for two hands.

### Phase 9: Release check

- Empty, loading and error states on every screen
- Dark mode, large system font, and one-handed reach
- A very long song in every view, in the editor and in a PDF
- Restore on a clean install, and an update installed over the previous version
- Code review for duplication and for anything that changes a song outside the editor

**Done when** all of this passes on the phone and no unfinished feature is visible.

## Technical choices

| Need | Choice |
|---|---|
| App | Expo SDK 58, TypeScript, `expo-router` |
| Storage and files | `expo-sqlite`, `expo-file-system`, `expo-document-picker`, `expo-sharing` |
| State | `zustand`, `immer` |
| Validation | `zod` |
| PDF | `expo-print`, from HTML and CSS |
| Practice | `expo-keep-awake` |
| Chord theory | `tonal` |
| Guitar shapes | `@tombatossals/chords-db` (MIT) |
| Tests | `jest-expo` |

- Install Expo packages with `npx expo install`, so versions match the SDK.
- The viewer and the PDF use the same line-layout function, so they can't disagree.
- PDF page size is set through width and height, and landscape swaps them. Fonts are embedded in the HTML. All song text is escaped.
- For counting visible characters, check whether `Intl.Segmenter` exists in the app's JavaScript engine. If not, use `unicode-segmenter`.
- `expo-sqlite` doesn't run in Node, so repository tests use Node's built-in SQLite behind a small adapter.
- Look: charcoal, warm off-black and ivory with a muted teal or gold accent. See [design_prompts/main.txt](design_prompts/main.txt).

## After V1

In this order, one at a time:

1. **Import pasted "chords above lyrics" text.** Probably the biggest time-saver for entering songs.
2. **Bar-based chord charts** for instrumentals.
3. **Timing and small extras:** line timing by tapping along, which makes line and chord highlighting possible in practice mode. Also a metronome, chord inversions, sheet music notation, and password-protected backups.
4. **Optional sync.** Whole songs only. If two devices changed the same song, keep both copies. The app stays fully usable without an account, and nothing uploads without being asked. Sync doesn't replace backups, because deletions sync too. Choose the service then.
5. **AI, starting with one real feature:** chord suggestions for lyrics you supply. These are creative suggestions, not the original recording's chords.
6. **Audio analysis** of files you supply: key, tempo and chord drafts first, then note drafts. Try Basic Pitch (Apache-2.0) for notes. Essentia.js is AGPL-3.0 and its npm package was last updated in 2022, so check both points before relying on it.
7. **Live listening, lyric alignment, section labelling and instrumental transcription,** only if step 6 proves accurate enough. Models that run on the phone belong here too.

Rules for AI features:

- Results are drafts that you accept, edit or reject. They never overwrite your own edits.
- Turning AI off never disables anything from V1.
- Secret keys never ship inside the app.
- Confidence is shown only if the tool really measures it.
- Add a provider interface when a second provider exists, not before.

## Dropped

| From the earlier drafts | Why |
|---|---|
| iPhone support | Android only for now. Expo keeps it possible later. |
| React Query | V1 has nothing to fetch |
| Building 12 UI components up front | Each is built when a screen first needs it |
| 15 database tables | They split up the "one song document" and make undo, backup and sync harder |
| Firebase accounts and sync in V1 | Moved to After V1 |
| Activity logs | No use in a single-user app |
| Backup checksum and ZIP format | A cut-off JSON file fails to parse, and every song is validated on import |
| Placeholders for notation, inversions, metronome, audio upload and listening | Features appear when they work |
| Timestamps and confidence markers as view layers | V1 has no timing or AI data to show |
| Mock AI services, capability registry and model-management screen | Nothing to manage until a real AI feature exists |
| Onboarding tour | Sample songs and helpful empty states do the job |
| Fixed subagent split | Most phases depend on the one before. Agents are used where a task suits them; see [CLAUDE.md](CLAUDE.md). |
