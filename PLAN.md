# ChordFlow build plan

ChordFlow is a private Android app for writing, practising and printing song sheets: lyrics with chords, guitar tabs and piano notes. It works offline and needs no account.

This plan replaces the earlier drafts in [docs/archive/](docs/archive/). Don't build from those. The rules that apply to every phase are in [CLAUDE.md](CLAUDE.md).

**Status:** Phases 1 to 15 are built and work in the browser preview. Still open are the checks on Android, first on the emulator and then on a phone: songs survive closing and reopening the app (Phase 1), export, uninstall, reinstall and import give identical songs (Phase 2), long accented lines wrap with every chord in place (Phase 3), entering a full song with the phone's keyboard, then force-closing the app, loses at most the last moment of typing (Phase 4), a full song scrolls smoothly to the end without the screen turning off (Phase 5), a multi-page song prints in airplane mode, with page numbers and with no chord separated from its line (Phase 6), an 8-bar riff can be entered, edited, undone and printed (Phase 7), so can an 8-bar piano part for two hands, which also survives a restart (Phase 8), and the app starts without a black screen, updates over an older version, prints and shares without internet permission, and stays readable with a large system font (Phase 9). A chord chart of 16 bars can be entered, edited, undone, practised and printed (Phase 10). Practice follows a song that was tapped along with on the phone, with a repeated chorus and with the repeat skipped (Phase 11). The metronome can be heard, sounds even, stays with the bars of a chart, and lets the music of other apps go on (Phase 12). An inversion chosen for a chord is still there after a restart, and the panel of a chord is easy to use with a thumb (Phase 13). A MusicXML and a MIDI file can be chosen from the phone's storage and opened, also a long one, and the piece can be read as sheet music, practised and printed, and is all there after a restart (Phase 14). The app finds the chords and the lines of a song in a file and through the microphone, without running out of memory and in a few minutes, and practice stays with the recording, also slower and after a tap (Phase 15). The two open Phase 0 checks belong to these: wrapping to Phase 3, and to Phase 7 whether a thumb hits the right place on the touch grid. Only a real phone can answer that, and whether the piano keys are easy to hit.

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
  schemaVersion: 4;
  id: string;                      // UUID
  meta: {
    title: string;
    artist?: string;
    kind: 'lyrics' | 'instrumental';
    key?: string;                  // 'Am', 'Bb'
    bpm?: number;
    timeSignature: { beats: number; unit: number };
    capo: number;                  // 0 = none, up to 11
    links: string[];               // references only
    notes: string;
  };
  sections: Section[];
};

type Section = { id: string; label: string; blocks: Block[] };
type Block = LyricLine | TabBlock | PianoBlock | ChartBlock;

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
  tuning: number[];                // MIDI pitch of each open string, string 1 first
  measures: {
    id: string;
    notes: { id: string; tick: number; durationTicks: number; string: number; fret: number;
      link?: 'slur' | 'slide' }[]; // how it follows the note before it
  }[];                             // string 1 is the thinnest, fret 0 to 24
};

type PianoBlock = {
  type: 'piano';
  id: string;
  timeSignature: { beats: number; unit: number };
  measures: {
    id: string;
    notes: { id: string; tick: number; durationTicks: number; midi: number; hand: 'L' | 'R';
      held?: true }[];             // goes on in the next measure
  }[];
};

type ChartBlock = {
  type: 'chart';
  id: string;
  timeSignature: { beats: number; unit: number };
  measures: {
    id: string;
    chords: { id: string; tick: number; chord: Chord }[]; // without a length
  }[];
};
```

### Rules

**Chord position**
- `at` is a position in the line counted in visible characters (graphemes), from 0 to the length of the text. An accented letter counts as one.
- A chord belongs to the letter it sits on. At the length of the text, it sits after the last letter.
- Text is normalised to Unicode NFC when it is entered.
- Chords with the same `at` are shown in array order. A chord-only line, such as an intro, has empty text and every chord at 0.

**Editing lyrics under chords**
- Chords before the edit stay where they are.
- Chords after the edit shift with the text. Text typed directly before a chord's letter moves the chord along.
- A chord after the last letter stays where it is when text is added at the end, so the new words appear under it. If the end of the line is replaced or deleted, that chord stays after the last letter.
- Chords inside deleted text move to the point of the edit. They are never deleted silently.

**Splitting and joining lines**
- A line is split at a position. The words before it stay, and the words after it become a new line directly below. Spaces at the cut are removed on both sides.
- Chords before the cut stay, and the others go with their letter. A chord on a removed space goes to the end of the upper line or to the first letter of the new line, whichever side of the cut it was on.
- If nothing but spaces follows the cut, all chords stay on the upper line, and the new line is empty.
- Joining puts a line at the end of the line above it in the same section. One space goes between them if both have words and there is no space there yet. The first line of a section can't be joined.
- When lines are joined, chords stay on their letters. A chord after the last letter of the upper line goes to the first letter of the joined words. If the lower line has no words, its chords go after the last letter.

**Placing chords**
- A new or moved chord goes after the chords that are already in the same place.
- One step left or right moves a chord to the nearest word start on that side. The end of the line counts as the last place. In a line without words, a step swaps the chord with its neighbour.

**Lines and sections**
- Moving a line up or down swaps it with its neighbour. The first line of a section moves up to the end of the section above, and the last line moves down to the start of the section below.
- A copy goes directly below the original. Everything in it gets a new ID.
- A section without a name disappears when its last line is deleted or moved away. A section with a name stays, even when it is empty.
- Starting a new section at a line moves that line, and those below it, into an unnamed section directly below. At the first line of a section, nothing happens.
- Joining a section with the one above puts its lines at the end of that section. The name of the upper section is kept, or the lower one's if the upper has none.
- A change that can't be made, such as moving the first section up, leaves the song as it is.

**Undo**
- Every change is one step. Typing in the same line or section name, one letter after another, counts as one step until anything else changes.
- A change that leaves the song as it was is not a step. The last 100 steps are kept. A new change clears what could be redone.

**Chords entered in another key**
- The editor shows the same key as the viewer. A chord entered there is moved back by the same amount and stored in the song's own key.
- Without a shift, or with one of a whole octave, it is stored exactly as entered. Otherwise its sharps or flats follow the song's own key, or what the song already uses most, as described under "Transpose". It may therefore come back with its other name, such as F# for Gb, but always with the same pitch.
- `{ text }` chords are stored as entered.

**Copying chords to another section**
- Only lines with words take part. The first such line of one section goes with the first of the other, the second with the second, and so on. Lines left over get nothing.
- A line that already has chords is never changed.
- If both lines have the same number of syllables, a chord goes to the start of the same syllable. Otherwise it goes to the word start nearest to the same point of the line, and the line is marked for checking.
- A chord after the last letter stays after the last letter.
- In a Hungarian song every vowel letter is a syllable. In other songs a group of vowels is one, and a silent `e` at the end of a word doesn't count.
- The start of a syllable is the consonant before its vowel. In the first syllable of a word, it is the start of the word.

**Chords**
- Chords are stored in English spelling. Hungarian/German naming (H for B, B for B♭) is a setting for typing and display. English is the default.
- In Hungarian naming, typing `H7` stores B7, and typing `B` or `Bb` stores Bb.
- An unusual suffix is kept as typed. The root and bass still transpose.
- A word that only starts with a chord letter, such as `Coda`, is kept as `{ text }`.
- `{ text }` chords are shown as typed and never transpose.
- Stored chords are the shapes a guitarist plays. The capo never changes them. A piano has no capo, so the Piano side shows them as they sound: G with capo 3 is shown as Bb.

**Transpose**
- Transpose is a view setting and never changes the stored song.
- It moves chords and piano notes. Tabs stay as written, and the app says so whenever a tab is visible.
- By 0 semitones, or a whole octave, chords stay exactly as written.
- Otherwise sharps or flats follow the new key. In C major, in A minor and in songs without a key, they follow what the song already uses most, and sharps win a tie.

**What a song shows**
- Each song remembers its instrument (Guitar or Piano, starting with Guitar) and its layers: song details, section labels, lyrics, chords, guitar tabs, piano notes and chord diagrams. All start switched on, except the diagrams.
- There are four views. Lyrics shows only the lyrics. Chords shows lyrics, chords, tabs and piano notes. Diagrams shows the same with chord diagrams. Notes shows only the tabs and piano notes, and is offered for a song that has any.
- Choosing a view leaves song details and section labels as they are. When the other layers match none of the views, none is marked as chosen. A layer for something the song doesn't have never matters.
- On the Guitar side, chords and key are moved by the chosen transpose. On the Piano side, they are moved by the transpose plus the capo.
- The title is always shown. Hiding a layer never changes the song.

**Practice**
- The reading guide is a fixed height on the screen, about a third of the way down. The line at the guide is the last one whose top has reached it. In a gap between two lines, it is still the line above the gap. Before the first line, it is the first line.
- The length of the song is the time from the top of the first line to the bottom of the last one at the guide, at an even speed. It is a view setting, so the text size, the screen and the shown layers never change how long the song takes.
- Until a length is set, it is estimated and shown with "about". Each line on the screen counts as 6 seconds, and so do neighbouring lines of a tab typed as text together. A bar of a guitar tab, of piano notes or of a chart counts with its real duration at the song's BPM, which counts quarter notes, or as 2 seconds without a BPM. The estimate is a whole number of seconds. A length is at least 0:10 and at most 60:00, also when it is estimated. Only a song that shows nothing but bars, and has a BPM, takes exactly as long as its bars until a length is set, even if that is less than 0:10.
- A length is typed as minutes and seconds, `3:45`. `3.45` and `3,45` mean the same, because a number keyboard may have no colon. Seconds have two digits and stay below 60. A number on its own means minutes.
- The − and + buttons go to the next lower or higher multiple of 5 seconds.
- A tap on the text brings that point to the guide. Playing goes on from there, and a paused song stays paused. A tap in a gap leads to the top of the next line. A tap above the first line leads to its top, and a tap below the last line leads to the top of the last line.
- While a finger moves the text, playing waits. It then goes on from the new place.
- Scrolling stops when the bottom of the last line reaches the guide. Play then starts again from the first line.
- When the text size, the shown layers or the screen change, the same line stays at the guide, at the same part of its height. If that line is no longer shown, the top of the nearest line before it takes its place, or else the top of the first line.
- The countdown is a setting for all songs, and is off at first. It runs only when playing starts at the first line.
- Playing waits while a panel is open, and stops when the app goes to the background. The screen stays on as long as the practice page is open.
- The practice page has its own text size for each song.
- Each row of a guitar tab or of piano notes counts as one line at the guide, and so do neighbouring lines of a tab typed as text together.

**Practice: tapping along**
- The times of a song come from tapping along with it once. They are seconds from the start, one for each line that begins, in the order in which the lines are played, and one for the end of the song. A line that is played twice has two times.
- The times are a view setting, like the length. They never change the song, and every backup has them.
- Guitar tabs, piano notes and chord charts need one tap, when they begin. So do neighbouring lines of a tab typed as text together.
- After a tap, the next line on the page is expected. At the end of a section that was played before, the first line below everything that has been played is expected instead. If there is none, and after the last line, the end of the song is expected.
- A tap on a line in the text means that this line begins now. Lines that are passed over that way are left out when the song plays, unless they are played at another time.
- "One tap back" removes the last tap. The clock goes on.
- To correct a part, choose the line where it begins. The times before it stay, and the clock starts at the time that this line has. "Keep the rest" then keeps the old times after the last tap. They move by as much as the time of the last tapped line has changed.
- With "Chords too", every chord above the words gets a tap of its own. A chord at the very start of a line shares the tap of the line. Marks such as `N.C.` get none.

**Practice: playing in real time**
- Each line reaches the guide at its time, and moves evenly past it until the next one begins. Until the first line begins, the text waits at that line.
- A line without a time of its own shares the time of the nearest tapped line above it. They divide it in the proportion of their estimated lengths, so lines of words get equal parts. This covers new, split and hidden lines. Lines above the first tapped line share the time before it.
- The time of a line that is hidden or deleted goes to the line that was playing before it. If there is none, the text waits longer at the first line.
- The rows of a guitar tab, of piano notes and of a chart share its time by the number of their bars. All bars of it are equally long.
- A song that shows nothing but guitar tabs, piano notes and charts needs no taps. Every bar gets its real duration, scaled to the length of the song.
- Without times, every other song scrolls evenly, as above. "Scroll evenly" does the same for a song with times, and keeps them.
- A repeat begins when the text goes back, or when a line is played twice in a row. It ends at the first line below everything that was played before the repeat began, or with the song. Going back once more in between doesn't begin another one.
- A song without its repeats only moves down. It is shorter by their time. When repeats are switched off during one, playing goes on at its end.
- One tap skips a repeat, from the moment when the line before it begins until it is over. Before the repeat, the line at the guide is finished first. Playing then goes on at the end of the repeat. If nothing follows, the song ends.
- A shorter or longer length makes the whole song faster or slower. The length includes the repeats that are played.
- A tap on a line leads to the start of that line, and in a row of bars to the start of the bar that was tapped, because that is when it is heard. When a line is played more than once, the time nearest to the current one counts. A line that isn't played leads to the next line that is, or else to the last one before it. A tap above the first line leads to the start of the song, with its intro.
- When the text size, the shown layers or the screen change, the time stays the same.

**Practice: what lights up**
- The line at the guide always lights up. With "Lines and bars", the current bar does too, wherever the time of its bars is known: in a song with times, and in one that shows nothing but bars.
- With "Chords too", the chord of the line at the guide that started last lights up. In a chart, that is known from its beats, and only a chord of the current bar counts. Above words, only a chord with a tap of its own can light up. The app never guesses its time.

**Metronome**
- The BPM counts quarter notes, as everywhere. A bar has as many beats as the upper number of its time signature, and each beat is as long as the lower number says. So 6/8 has six beats, each half as long as a quarter note. Every beat has a click and a light, and the first click of a bar is higher.
- The BPM found by tapping is the average speed from the first to the last tap, rounded to a whole number. It needs at least three taps, and only the last eight count. After a pause of more than three seconds, a tap begins a new count. The result is never below 20 or above 400.
- −1 and +1 lead to the next whole number, and −5 and +5 go four further. They stop at 20 and 400.
- When the speed or the time signature changes while the metronome runs, it goes on from the same point of the current beat.
- In practice mode, the click runs only while the text moves. In a song that shows nothing but bars and doesn't follow taps, it follows these bars exactly, each with its own time signature, also when the song is faster or slower than its BPM.
- In every other song, the click is steady, at the BPM and the time signature of the song. It begins with the first beat of a bar whenever the text starts to move: after Play, after a tap on the text, after a finger moved it, and after a panel. Repeats, and skipping one, don't disturb it.
- In a song that follows its taps, the steady click gets slower and faster with the song. The page says that it can drift away from the text. In a song that scrolls evenly, the length only sets the speed of the text, and never changes the click.
- The page shows the BPM that is heard. For a song without a BPM, the app asks for one, and never guesses.
- Keeping a BPM in the song changes its details, like the page "Song details" does. In a song that shows nothing but bars, a length that was set goes away, so that the bars play at this BPM.
- The BPM belongs to the song. Whether the click is on belongs to its view settings, and is off at first. Sound, light, and the BPM and time signature of the metronome's own page are app settings. Sound or light always stays on. Every backup has all of them.
- The metronome stops when its page is closed and when the app goes to the background. Music from other apps goes on.

**PDF**
- A PDF starts with what the song page shows. "As on screen" uses the instrument of the song and its choice of lyrics and chords. "Lyrics" shows only the words. "Chords" shows words and chords. "Guitar sheet" and "Piano sheet" show words, chords and diagrams for that instrument, whatever the song page shows. "Guitar tab" and "Piano notes" show only those, for that instrument. "Full arrangement" shows words, chords, tabs and piano notes, with the chords as a guitarist plays them. These three aren't offered for a songbook, and only for a song that has what they show. "Full arrangement" needs both tabs and piano notes.
- Song details, section labels, guitar tabs, piano notes and diagrams have their own switches. They start as on the song page. "Lyrics" switches the tabs and the piano notes off, and the other contents switch them on. Choosing a sheet switches the diagrams on, the other contents switch them off, and "As on screen" goes back to the song page's choice.
- "Piano notes as" and "Note names" start with the song's choice, and can be changed for a PDF with piano notes. In a songbook, each song follows its own choice. Sheet music is printed like on the screen.
- The switch for tabs is offered when the content is for a guitarist, and the one for piano notes when it is for a pianist. "Guitar tab" and "Piano notes" offer neither, because nothing would be left. A full arrangement offers both, and so does a songbook with "As on screen", "Lyrics" or "Chords", because its songs can have different instruments.
- In a full arrangement of a song with a capo, a line under the title says that the piano notes are written as they sound.
- The chords and the key are the ones on the screen, with the chosen chord names. A piano sheet shows them as they sound, with the capo added, and a guitar sheet shows the shapes to play with the capo. The key stands under the title whenever it is known, even without song details.
- With song details, the artist, capo, BPM and time signature stand under the title, and the song's notes after its last line. Links aren't printed.
- A line never splits from its chords, and a section name never stands alone at the bottom of a page or column. A section of up to 8 lines stays together if it fits on a page, except the first one, which always starts under the title. A longer one never leaves its first or last line alone, except next to a row of piano notes, which can need a page of its own. A row of a guitar tab never breaks, and counts as three lines. A row of piano notes never breaks, and counts as many lines as it is high. It is made smaller if it would take more than four fifths of the height of a page.
- A line that looks like a guitar tab, and has no chords on it, is printed in a fixed-width font and never breaks. Tab lines directly below each other stay together. If the longest one doesn't fit the column, all tab lines of that song get smaller.
- Diagrams stand under the title, or together on the last page. There, each chord appears once for each instrument, in alphabetical order, larger, and with finger numbers or note names. If the songs of a songbook show different shapes of the same chord, each of them appears once.
- Paper, layout, columns, text size and the place of the diagrams are remembered for the next PDF.
- The bottom of each page has the song's title on the left, and the page number with the number of pages on the right. A WebView older than version 131 leaves them out.
- A file is named after the song and its artist, `Title - Artist.pdf`, or after the songbook. Characters that files or web addresses can't have (`\ / : * ? " < > | # %`) become spaces, spaces at both ends and repeated ones disappear, and so do dots at both ends. The name before `.pdf` is at most 200 bytes long, and is never cut inside a visible character. A name with nothing left becomes `ChordFlow`.

**Songbook**
- A songbook is one PDF of several songs. Its first page has the title and the numbered list of songs, with their artists. The list has no page numbers, because Android can't fill them in.
- Every song starts on a new page, with its number before the title, and in its own key.
- The switches for details, labels, tabs, piano notes and diagrams count for all songs. At first, all but the diagrams are on.
- The order is A to Z, or the order in which the songs were chosen. A to Z follows the Hungarian alphabet, numbers inside titles count as numbers, and songs with the same title follow their artist.
- The last title, order and choice of songs are remembered. A song that is no longer in the library is left out without a message. A song that can't be read is left out and named.

**The notes of a chord**
- They are listed from the root upwards, in English spelling, such as C E G for C and B D F# for Bm.
- A double sharp or double flat is written as the plain note: the last note of Cdim7 is A, not Bbb.
- A bass note, as in D/F#, is given separately, whether or not it belongs to the chord.
- A `{ text }` chord, or a suffix nobody can be sure about, such as `C2` or `C7alt`, has no known notes. The app says so.

**Guitar shapes**
- The shape library has mistakes, so each shape is checked against the notes of the chord before it is shown. The app never invents a shape.
- Every string that sounds must play a note of the chord.
- Every note of the chord must sound. Only a perfect fifth may be missing, and only in chords of four or more notes.
- With a bass note, the lowest sounding string must play it. A bass note that isn't part of the chord may sound on the lowest string only.
- If a chord with a bass note has no shape, the app says so, and offers the same chord without the bass note, labelled as such.
- A shape can also come from a listed one by muting one or two of its lowest strings, if at least four strings still sound and the lowest note is then a different one. The fingers stay as listed, and every note is checked like those of a listed shape.
- The usual shape of a chord has its root at the bottom. If there is none, the next note of the chord that has a shape takes its place, and the app names that note.
- With the root at the bottom, shapes keep the order of the library, which starts with the most common one, and a muted shape stands where its listed shape stands. Shapes that are listed under another chord with the same notes come last.
- With another lowest note, shapes that are listed under exactly that name, such as D/F#, come first, then the others listed under that chord, then those listed under other chords, and then the muted ones.
- The same shape is never listed twice.

**Piano keys**
- The keyboard shows which notes belong to the chord. It doesn't claim to be a fingering.
- The notes go upwards from the root in their order, each on the next key that plays it. With another lowest note, all others stand on the nearest keys above it. A bass note is added below them.

**Inversions**
- Any note of a chord can be chosen as its lowest one, separately for guitar and piano. What was seen last is remembered.
- The choice belongs to the chord as it is stored in the song. It is kept as the distance from the root, so it moves along when the song is transposed. The same chord with a sharp or a flat name, such as G# and Ab, has the same choice.
- A choice that isn't a note of the chord doesn't count. A damaged guitar shape is left out, and the lowest note stays.
- A guitar shape that was chosen counts only for the chord it plays. In another key, the first shape with the same lowest note is shown, or the usual shape if there is none.
- A chord that is written with a bass note keeps it. Only its guitar shape can be chosen.
- Choices are view settings. They never change the song, and every backup has them.
- With "Lowest notes in chord names", which is off at first, a chord whose shown lowest note isn't its root gets that note added to its name, such as C/E. This counts for the names above the words, in charts and on diagrams, on the song page, in practice mode and in a PDF. The editor always shows the names as they are stored.
- A tap on a chord always opens the chord that is stored there, also when two chords have the same name on the screen.

**Chords close together**
- A switch for the Piano side, off at first. Each chord gets one position for the whole song, so that the hand moves as little as possible from chord to chord, in the order in which they are written.
- The movement between two chords is the number of keys that the fingers move, black and white. The notes of both chords are matched from low to high so that the sum is as small as possible. A note that only one of them has doesn't count. Chords whose notes aren't known are passed over.
- The first chord whose notes are known has its root at the bottom, or the lowest note that was chosen for it. The others stand at most seven keys higher or lower than it, measured at their lowest notes. A chosen lowest note always stays.
- A written bass note stands below the chord, on the nearest key. It is for the other hand and doesn't count.
- With up to eight different chords, no other combination has less movement. With more, the app searches from many starting points, and at least no single chord could stand better.
- All keyboards of the song show the same part of the piano. A written bass note below that part makes only its own keyboard longer.
- It is a suggestion for reading, not a fingering.

**Tight chords**
- A chord may hang over following letters that have no chord. A gap opens only when it would collide with the next chord.
- Inside a word, a hyphen line fills the gap, so the word still reads as one. Between words the gap stays empty.
- Hyphens are only drawn. They are never stored in the lyrics.

**Limits**
- Every ID is unique within its song. Chords stay inside their line or measure, and notes inside their measure.

**Timing**
- There are 480 ticks per quarter note. `tick` counts from the start of the measure.
- A note stays inside its measure. A longer note is entered as two. For piano notes, the first of them can be marked as held, so that the key is pressed only once.
- A tab, piano or chart block copies the song's time signature when it is created. Changing the song's setting later affects new blocks only.
- Octaves and note names are derived from `midi`, never stored.

**Guitar tabs: entering notes**
- A place is a string and a time in a bar. A tap on a note chooses it. A tap anywhere else chooses the empty place at the start of that step, also under the tail of a longer note. When several notes start in one step, the one nearest to the finger is chosen.
- A fret number puts a note at an empty place, or changes the fret of the note that starts there. The place stays chosen.
- Two notes on the same string never overlap. A new note is shortened where the bar ends or the next note on its string begins, and it shortens a note on its string that still sounds.
- A new note gets the length that was chosen last. At first, this is 1/8.
- Steps are 1/4, 1/8 or 1/16 of a whole note. The last step of a bar is shorter when the bar doesn't divide evenly. The step size only decides where new notes can go, and never changes a note.
- "Longer" and "Shorter" go to the next higher or lower multiple of the step. A longer note stops at the next note on its string or at the end of the bar. A note that isn't longer than one step can't get shorter.
- Lengths are named as parts of a whole note, such as 1/8, 3/16 or 1.

**Guitar tabs: marks**
- A mark joins a note to the one before it on the same string of the same tab, also across a bar line. `slur` is shown as `h` when the fret goes up and as `p` when it goes down. `slide` is shown as `/` when it goes up and as `\` when it goes down.
- A mark without a note before it, or with the same fret as that note, isn't shown and can't be added. It stays stored, so it comes back when the notes fit again. Choosing the same mark again removes it, and choosing the other one replaces it.

**Guitar tabs: bars and tunings**
- A new tab has four empty bars, the time signature of the song and the standard tuning. It goes directly below the chosen line or tab, or to the end of the chosen section, or else into a new section at the end of the song.
- A copied bar goes directly after the original, with new IDs. An empty bar can be added after any bar. Clearing a bar deletes its notes. The last bar that is left can be cleared, but not deleted.
- The tunings are Standard, Drop D, half a tone lower, Open G and DADGAD. Another tuning never changes the fret numbers.
- The names of the strings follow the chord naming, so B is H in Hungarian. An `E` on the highest string is written small, as `e`.

**Guitar tabs: showing them**
- Tabs are shown on the Guitar side only. The Piano side doesn't show them, and a song that has nothing else says so there.
- "Guitar tabs" is a layer, and is on at first. The view Lyrics switches it off, and the other views switch it on.
- A section name is shown when lyrics or chords are shown, or when its section has a tab that is shown.
- With a capo, fret 0 is the capo.
- A tab is drawn in rows with string names, bar lines, fret numbers, marks and the beats of each bar. A row holds as many bars as fit, and a bar never breaks. A bar that is too wide on its own is drawn smaller. The beats are counted in the lower number of the time signature, so 6/8 counts to 6. A mark stands in the row of the note that it leads to.
- Within a bar, distance is time: the same time takes the same width. Numbers and marks never touch each other.
- Rows are stretched to the full width, except the last one, which is stretched at most as much as the row above it. A tab with one row isn't stretched.
- A tuning other than the standard one is named above the tab, with its notes from the lowest string to the highest.
- Tabs typed as text stay text. Lines without chords that look like a guitar tab are shown in a fixed-width font on every page, and never break. If the longest one doesn't fit, all of them in that song get smaller.

**Piano notes: entering notes**
- A place is a time in a bar and a hand. The upper part of the grid is the right hand, and the lower part is the left. A tap on a note chooses only that note. A tap anywhere else chooses the notes of that hand that start in that step, or the start of the step if there are none, also under the tail of a longer note. When several notes start in one step at different times, the time nearest to the finger is chosen.
- A key of the piano adds a note at the chosen time, for the chosen hand. If the chosen hand already has that note there, the key removes it. If only the other hand has it, the note changes hands and keeps its length. Afterwards all notes of the hand at that time are chosen.
- One key never sounds twice at once, in either hand. A new note is shortened where the bar ends or the next note on its key begins, and it shortens a note on its key that still sounds. Notes on different keys may overlap freely.
- A new note gets the length that was chosen last. At first, this is 1/4. The steps and the names of lengths are those of the guitar tabs, and so are "Longer" and "Shorter".
- "Longer", "Shorter" and "Delete" change the chosen note, or else all chosen notes, each as far as it has room. When the chosen notes have different lengths, the shortest is shown.
- "Next" goes on by the length that is shown: to the end of the shortest chosen note, or one length on from an empty time. From the end of a bar it goes to the start of the next one. "Back" goes to the nearest earlier place where a note of that hand or a step starts, also in the bar before.
- The keyboard has the 88 keys of a piano, from A0 to C8, and shows them from one C to the next. Each hand remembers its octave, starting with C4 for the right hand and C3 for the left. A chosen note brings its own octave.
- New parts, bars and copies follow the rules of the guitar tabs. A new part goes to the same places as a new tab.

**Piano notes: held notes**
- A note is held when it is marked, ends with its bar, and the next bar of the same part begins with a note of the same hand on the same key. It then goes on there. This can continue over several bars.
- "Hold" in the editor marks the chosen notes that end with their bar. If the next bar doesn't begin with that key yet, a note of the length that was chosen last is added there. At the end of the last bar, a new bar is added first. When the other hand has that key there, the note can't be held.
- "Hold" on a held note removes only the mark. Both notes stay, and the second one is played again.
- A mark that doesn't count any more is removed: when either note is deleted, moved to the other hand or doesn't reach the end of its bar any more, and when a change of bars parts them.
- Blocks of a held note are drawn as one, with one name. When a row ends between them, the first one reaches the end of the row, and the second one begins at the start of the next row with its name. In the editor, the blocks touch at the bar line, and the second one has no name.
- On sheet music, a tie joins them. When a row ends between them, each row has its part of the tie. The second note has no sign and no name. When it differs from the key signature, the next note on its line has its sign again.

**Piano notes: pitch and names**
- Piano notes are stored as they sound. The transpose moves them. The capo doesn't, because it only changes what a guitarist plays.
- The editor shows them in the same key as the song page. A note entered there is moved back by the transpose when it is stored.
- Sharps or flats follow the key on the Piano side, as for chords. The names follow the chord naming, so B4 is H4 in Hungarian. C4 is middle C, MIDI number 60.

**Piano notes: showing them**
- Piano notes are shown on the Piano side only, as tabs are on the Guitar side. A song that has nothing else to show says which instrument to choose.
- Adding a tab or piano notes switches the song to that instrument, so new notes are never hidden.
- "Piano notes" is a layer, and is on at first. It follows the views in the same way as "Guitar tabs". Display lists the layer of the chosen instrument only, and only in a song that has something for it.
- A section name is shown when its section has piano notes that are shown.
- The notes are drawn as blocks in rows of bars, with the names of the pitches at the left and the beats below. A block starts at the time of its note, is as long as the note, and carries its name. A very short note is drawn wide enough for its name. Blocks never touch the next one on the same pitch.
- On the screen, a row of bars has a line for each pitch that occurs in it, from high to low, first for the right hand and then for the left. A hand without notes in a row of bars keeps one empty line. A hand without any notes in the whole part isn't shown, unless the part is empty.
- In a PDF, a row of bars has a line for every half tone from the lowest to the highest note of the whole part, for both hands together. The lines of black keys are shaded. An empty part shows the octave from C4 to B4.
- Notes of the right hand are filled, and those of the left hand are outlined. When both hands play, a line above the part in a PDF explains it.
- Bars wrap and stretch as in a guitar tab, on the screen and in a PDF.
- The notes can also be shown as sheet music, by the rules below. "Piano notes as" in Display chooses Blocks or Sheet music for each song, for the song page and practice mode. A song starts with Blocks. The editor always shows blocks.

**Piano notes: as sheet music**
- The right hand has the upper staff and the left hand the lower one. A hand without any notes in the whole part has no staff. An empty part has both.
- Each hand has one clef in the whole part, treble or bass: the one that needs fewer ledger lines, or else treble for the right hand and bass for the left.
- The key signature is the one of the key on the Piano side, so it has the transpose and the capo in it. A key with more than seven signs is written as its simpler twin. Without a key there is no signature. The time signature stands at the start of the part.
- A pitch that belongs to the key is spelled as in the key signature, so F# major has E#. The leading note of a minor key is spelled as the raised seventh step, unless it would need a double sharp: C# in D minor. Every other pitch has a sharp or a flat as the other names of the song do.
- A sharp, flat or natural sign stands before a note that differs from the key signature, or from the last sign on the same line or space in this bar and hand. It counts until the end of the bar.
- Notes of one hand with the same start and the same length are one chord. When notes of a hand overlap with different starts or lengths, it has two voices in this bar: the upper one with stems up, the lower one with stems down. When two voices aren't enough, the lower voice is cut wherever one of its notes starts or ends, and the pieces are joined with ties. No note loses or gains any length.
- Values go from a whole note to 1/32, with at most one dot, and none on 1/32. A length that needs more is written as tied notes. Notes are cut where a beat, or the middle of a bar with four beats, would be hidden. A note may hide one only if it starts or ends on an equally strong time, or stands exactly around it with at least its distance, such as the quarter in 1/8 1/4 1/8. In 6/8, 9/8 and 12/8, a note goes over a beat only from beat to beat.
- A beat can be divided into 3, 5, 6 or 7 equal parts instead of 2, 4 or 8, and so can half a beat into 3, and two beats of a bar with an even number of beats into 3. These groups have their number. Six equal notes are two groups of 3, unless a note goes over the middle of the beat. In 6/8, 9/8 and 12/8, a beat is three eighths, and each eighth can be divided into 3.
- A rhythm that fits none of these is rounded in the picture, and a line below the row names the bars. The stored notes never change.
- In 5/8 and 7/8, the beats are pairs of eighths, and the last beat has three.
- Rests stand only where the whole hand is silent. They never hide a beat or the middle of a bar, and only a rest of whole beats in 6/8, 9/8 or 12/8 has a dot. A hand that is silent for a bar has the rest of a whole bar.
- Notes of 1/8 and shorter are joined with beams within a beat. When half a bar of 4/4, or a whole bar of 2/4 or 3/4, has nothing but eighths, one beam joins them.
- Note names are a switch in Display, "Note names", off at first. Each note then has its name at its right, without the octave, and in the chosen chord naming. A tied note has it only at its beginning.
- The space between two staff lines is two fifths of the text size. Bars wrap and stretch as before, and a bar that is too wide is drawn smaller. The small number above a row, except the first, is that of its first bar.

**Music files**
- "Open a music file" on the page "New song" makes an instrumental with piano notes out of a MusicXML file (`.musicxml`, `.xml`, `.mxl`) or a MIDI file (`.mid`). The same button in the editor adds the notes to the open song, as one step to undo. Without section names in the file, they go below the chosen line. Otherwise, or when no line is chosen, they become new sections, after the section of the chosen line or at the end. The details of that song stay as they are. The notes are read in the key on the screen, as for pasted chords, so they look there as they do in the file.
- The file is read on the phone, and what it is follows from its content, not from its name. A file over 10 MB, or one that is damaged, has no notes, has more than 2,000 bars or is of another kind is refused with a reason. For a MuseScore file (`.mscz`), the app says how to export MusicXML. PDF scores can't be read.
- Nothing is saved before the preview. It shows the title, the composer, the key, the BPM, the number of bars, the first bars as they will look, and what was simplified or left out. Whether the notes are shown as blocks or as sheet music can be chosen there.
- Each staff or track with notes is a part. For each one, you choose right hand, left hand, split at middle C, or leave out. In a split part, notes from C4 upwards are for the right hand. With two staves of one instrument, the app suggests right and left. Two parts whose names differ only in right and left, such as "Piano (right)" and "Piano (left)", count as two staves of one instrument. With one part, it suggests the split if there are notes on both sides of it, or else the hand of that side. With several instruments, it suggests the first piano (by its name) with two staves, or else the first instrument with two staves, or else the first piano, or else the first one, and leaves out the others.
- One key sounds only once at a time. When two chosen parts play the same key together, the longer note stays. When a key is pressed again while it still sounds, the first note ends there.
- A note over a bar line becomes held notes. A new time signature or a named section begins a new part of the song, and a note doesn't go on into another part. It is played again there, and the preview says so.
- The first bar may be shorter than its time signature, as an upbeat. It becomes a full bar, with a rest in front. Two short bars in a row that fill one bar together become one bar. Any other short bar is filled up with a rest at its end. A bar that is longer than its time signature gets a longer one of its own.
- Title, composer (as the artist), the first key, the first BPM (counted in quarter notes, rounded, and left out below 20 or above 400) and the first time signature go into the details. Without a title, the song is named after the file.
- **MusicXML:** repeats and their endings are written out. Jumps (D.C., D.S., Coda, Fine) aren't followed. Grace notes, percussion, words and chord names are left out and counted. Other signs, such as slurs, loudness, fingering and pedal, are left out. Notes sound as written for the instrument, with its transposition.
- The app has one BPM for a song. When the speed changes in the file, the preview says so.
- **MIDI:** the notes of the drum channel are left out and counted. A track with several channels is one part for each of them. Two tracks with the same name, channel and instrument count as two staves of one instrument, the higher one first, and so do the parts of a file that has only two. A part is named after its track, or else after its number and the kind of its instrument.
- A first time signature that lasts only for one bar, shorter than the bars after it, is an upbeat. When a new time signature comes in the middle of a bar, that bar is filled up with a rest.
- MIDI has no written rhythm, so starts and ends are rounded to the shortest note, 1/8, 1/16 or 1/32. With "Triplets" on, a beat of a part may have three equal parts instead, or six from 1/16 on, when its notes start clearly nearer to those. In 6/8, 9/8 and 12/8, there are no triplets.
- Players and programs let go of a key a little early. A gap of at most an eighth of the length of the note, and never more than a 1/8 note, is closed, up to the next note of the part or the next beat. Every note keeps at least the shortest length.
- The app suggests the longest value that moves no start of a note by more than a 1/64 note, without triplets if possible. For 1/32, it has to be half of that, because almost anything played by hand is near a 1/32 note. When none does, but nine of ten notes start exactly on one of these, it suggests the one that fits the most notes, and 1/16 otherwise. The preview says how many notes started more than a 1/64 note somewhere else, and how many became one with another on the same key.

**Chord charts: entering chords**
- A chart shows the chords of a song by bars. A chord starts at a time in its bar and lasts until the next one, or to the end of the bar. When the next bar begins without a chord, the last chord goes on until its first one. A bar without any chord plays the bar before again. Two chords of a chart never start at the same time.
- The places in a bar are its beats and the points halfway between them, named `1`, `1½`, `2` and so on. When the lower number of the time signature is 8 or 16, only the beats are places. So 4/4 has 8 places, 3/4 has 6, 6/8 has 6 and 7/8 has 7.
- A chord put at an empty place is added there. At a place that has a chord, it replaces that chord. The place stays chosen.
- "Next bar" goes to the first place of the next bar. In the last bar, it adds an empty bar to the chart first.
- New charts, bars and copies follow the rules of the guitar tabs. A new chart goes to the same places as a new tab, and has four empty bars in the time signature of the song.
- Repeats are written out. There are no repeat signs.

**Chord charts: showing them**
- The chords of a chart are chords like those above the words. They transpose, follow the capo and the chord naming, count when sharps or flats are chosen, and have diagrams. One entered in another key is stored in the song's own key.
- Charts belong to the layer "Chords", for guitar and piano. The views Lyrics and Notes don't show them. A song with a chart and without any words doesn't offer "Lyrics", on the song page or in a PDF.
- A section name is shown when its section has a chart that is shown.
- All bars of a chart have the same width. A row has four bars, or two if anything in the chart doesn't fit that way, or one. A chart with fewer bars than fit in a row doesn't fill the row. If something doesn't even fit into a bar as wide as the row, the whole chart gets smaller.
- A chord stands at the place of its time: halfway through the bar, it stands in the middle. Where names would touch, they are pushed apart, as little as needed. A name never touches another one and never leaves its bar.
- An empty bar shows `%`, which means: play the bar before again. Empty bars before the first chord of the chart stay empty.
- When a chord of a bar starts between two beats, small numbers above the names of that bar say when each one starts, such as `1` and `4½`. Other bars have none.
- The time signature stands above the first row, at its right end.
- In practice, a row counts as one line at the guide, and a bar with its real duration, as for tabs. In a PDF, a row never breaks, and counts as two lines.

**Recordings: finding the chords**
- You supply the words and the recording. The app never writes words. Everything is worked out on the phone.
- The app first finds out how the recording is tuned, up to a quarter tone higher or lower, so that a guitar tuned a little low gives the right chords.
- A chord shorter than half a second is left out, and the chord before it goes on. At the start of the recording, the one after it begins earlier. The same chord twice in a row is written once. Where no chord is heard, or one that the app can't name, nothing is written.
- The draft starts with simple chords: the root, minor and 7. Everything else is dropped: Cmaj7 and C6 become C, Cm7 becomes Cm7, Dsus4 becomes D, Bdim and Bdim7 become Bm, and a bass note goes away. A switch shows every chord as it was heard. Chords that are the same after that are written once.
- The song stores the shapes that a guitarist plays. With capo 2, a heard A is written as G.
- Sharps and flats follow the key of the song, as described under "Transpose". If the song has no key, the app suggests one: the major key whose own six major and minor chords sound longest, or its minor key when that one's key chord sounds longer. In a tie, the key chord that sounds longer decides. It is only written when you say so.

**Recordings: finding the lines**
- The app listens for the words of the song. Punctuation, chords, lines without words and anything with a digit, such as `(2x)`, don't count, because they aren't written as they are sung.
- The lines of a section are sung in their order. After a section, the song goes on with the next one, or goes back to an earlier one, so a chorus that is written once can be sung three times. It may also leave sections out. Within a section, the song can go back to an earlier line and sing from there again.
- A line that is found has a time for each of its syllables. A line that isn't sung in the recording gets no chords and is marked.
- A line is marked as unsure when it was found at two places that are more than a second apart, depending on how strictly the app listens. The mark means "check this", and the app gives no percentage.
- Without the extra file for the words, chords are found all the same, and you tap the lines yourself while the recording plays.
- A line that was tapped and not found has no times for its syllables. They are spread evenly, 0.3 seconds for each, or closer when the next line begins earlier. The page says that these chords need a look.

**Recordings: chords above the words**
- A chord goes to the syllable that is sung when it changes. The next syllable counts instead when it is nearer and begins at most a quarter of a second later. The start of a syllable is the same as in "Copying chords to another section".
- Every line of words begins with the chord that sounds there, even if it didn't change. Of two chords on the same syllable, the one that sounds longer from there to the end of the line stays, and in a tie the later one.
- A chord that changes more than a quarter of a second after the last letter begins goes after the last letter. If it changes less than a second before the next line begins, it belongs to that line only.
- A part without singing gets a line of its own without words, when it is longer than 8 seconds and a chord begins in it, or when three or more do. It begins with the first of these chords. A part without singing is counted from the start of the last letter before it. Before the first line that is sung, it is a section named Intro, and after the last one a section named Outro at the end of the song. After the last line of a section, it is a section named Interlude below it, and between two lines of a section, a line without a name. If something without words already stands there, such as a tab, a chart or a line of chords, nothing is added, and it gets the time of that part. The same place never gets a second one. The names are in the language of the song, as the names that the editor offers.
- When a line is sung more than once with different chords, the most frequent ones count, and in a tie the first ones. Times that are marked as unsure only count when there are no others.
- Lines that already have chords keep them, unless you choose "Replace the chords". Tabs, piano notes and charts are never touched. The words are never changed.

**Recordings: the draft**
- The result is a draft. It is shown with the recording, and nothing is written into the song until "Use these chords". That is one step for undo.
- A tap on a line plays the recording from there, at the time of that line that is nearest. The page also shows the chord that sounds now and the one after it.
- With "Set lines", a tap on a line means that it begins now. The nearest time of that line moves there. If that time isn't marked and another line is sung in between, it stays, and the line is sung once more. "Not sung here" takes away the time of the line that lights up. One correction after the other can be taken back.
- The chords of a corrected line are placed again. Its syllables move along with it, or are spread evenly when it moves by more than a second. Lines that you set are no longer marked as unsure.
- The times that were found become the times of the song for practice mode, as if you had tapped along, with those of the chords. Where a repeat has other chords than the ones that were written, a chord gets the time of its syllable. A chord after the last letter then has none. Undo doesn't bring back older times.
- While the recording plays on an upright phone, the explanation and "Use these chords" make room for the song. Without the file for the words, only lines that were passed over are marked, not all that still come.
- Leaving the page asks first when there is a draft that wasn't used.

**Recordings: listening with the microphone**
- The microphone is only used while the page is open, after a press on Listen. Android asks for the permission the first time. Recording stops when the app goes to the background, and what was recorded until then stays.
- The page shows how loud it is, and says so when nothing was heard for four seconds or when it is too loud.
- After Done, the app looks for the chords at once. When the recording was cut off, by the app going to the background or after 15 minutes, you decide first. Less than 5 seconds is too short.
- The recording is only kept when you use its chords. Before that, leaving the page asks first.

**Recordings: keeping and playing them**
- A song has at most one recording. It is copied into the app's own storage when you use its chords. The page shows its size, and can delete it or find the chords again. Deleting a song deletes its recording too, but a restore never does, because it can be undone. A copy of a song has none.
- A recording is at most 15 minutes long. A file that is damaged, longer, or of an unknown kind is refused with a reason.
- Recordings aren't in the backup, and the backup page says so. The chords and the times are in it.
- In practice mode, a switch plays the recording along with the text. A song made slower or faster keeps its pitch. A tap on the text and a skipped repeat move the recording too. The text follows the recording, not the other way round: it waits when the recording is late, and catches up when it is ahead.
- The switch is there when the song has a recording and its times were found in it. Tapping along again gives the song other times, so the recording no longer fits. The page for tapping says so.
- While the recording plays, the metronome is silent, because its steady beat would drift away from the music. Its button is only there when the recording is switched off.
- The recording keeps its own key. When the song is transposed, the page says that the two no longer fit together.

**Recordings: the file for the words**
- It is about 370 MB and isn't part of the app file. It is opened once, like any other file, and then stays in the app's own storage until you delete it there. The app checks that it is the right file.
- It is the same for Hungarian and English, and needs no choice of the language.

**Pasted text**
- A line is a chord line when it has at least one chord, and everything else on it is a chord or a mark such as `|`, `x2` or `N.C.`. Marks are kept as `{ text }` chords, in their place in the order.
- Brackets and bar lines that touch a chord, as in `(Am` or `|G|`, become marks of their own, so the chord still transposes. They share its place. Parentheses that belong to the chord, as in `C(add9)`, stay part of it.
- Each chord goes to the letter below it. Before the first letter, it goes to the first letter. Above a space, it goes to the start of the next word. Past the end of the line, it goes after the last letter.
- Columns are counted in visible characters, and a tab character reaches to the next multiple of 8. Spaces at both ends of the words are removed, and the chords shift with them.
- A chord line followed by anything other than a plain line of words becomes a chord-only line.
- Chords inside the words, as in `[Am]Hello`, are read too, at exactly the place where they stand. Brackets without a chord stay in the words. A line with only bracketed chords is a chord-only line.
- A blank line starts a new section. So does a label on its own line: any text in square brackets that isn't a chord, or a known name in English or Hungarian, such as `Verse 1`, `Chorus:`, `Refrén` or `2. versszak`. The label is stored without brackets and colon. A label with nothing under it is kept as an empty section. A blank line directly after a label doesn't end its section.
- A label may share its line with chords, as in `Intro: Am F C`. The chords then become a chord-only line in that section.
- A section without a label stays unnamed (an empty label).
- Lines of a guitar tab stay plain text lines.
- Chord names are read in English or Hungarian naming, chosen for each paste.
- Any line can be switched by hand between chords and plain words. Nothing pasted disappears silently.

**Large fonts**
- The app follows the phone's font size, up to 2 times. Words, chords, tabs and piano notes grow together, so every chord stays above its syllable, and no bar and no letter of a tab gets lost.
- Buttons, menus and forms grow too, and wrap when they need more room.
- Text in a place that can't grow, such as the piano keys, the fret numbers, page titles and rows of short buttons, grows up to 1.3 times.
- The phone's font size never changes a PDF.

**Long songs**
- The song page and the editor draw the first 24 lines, and more whenever the end of the drawn ones comes near. The chosen line is always drawn.
- There, each bar of a guitar tab counts as a line, and each bar of piano notes as two, so a long part is drawn in steps too.
- Practice draws the first lines at once and adds the others right after them, a few at a time. Playing can start before that is done. Until a line is drawn, it counts with the usual height of the others.

**When something goes wrong**
- An unexpected error in a page shows what happened, with "Try again" and "Back to the library". The rest of the app goes on working.
- A page that can't load says why. "Try again" is offered where it can help, and a song that can't be opened offers the way back to the library.
- "Loading…" appears only when something takes longer than a moment.
- An unknown address leads to the library.

**New songs and copies**
- A new song is "With lyrics" or "Instrumental". An instrumental starts with an empty guitar tab, piano notes or a chord chart, and opens in its editor. The type can be changed later, and only decides the filter in the library. The filter is shown when the library has both types.
- Only the title is required. The key is typed in the chosen chord naming, and BPM accepts `92.5` and `92,5`.
- A duplicate gets a new ID, "(copy)" after its title, and the same view settings.

## Storage and backup

**SQLite, four tables**

| Table | Contents |
|---|---|
| `songs` | `id`, `doc` (the song as JSON), `schema_version`, `revision`, `deleted_at`, plus copies of title, artist, kind, key, BPM and updated date for the library list |
| `song_view_prefs` | Per song: visible layers, instrument, transpose, font size, and for practice the text size, the length of the song, its times, whether it goes back for repeats and whether the recording and the metronome are on |
| `app_prefs` | Theme, chord naming, countdown, what lights up in practice, whether songs go back for repeats, the metronome, PDF choices, the last songbook, date of the last export |
| `restore_snapshots` | The last three copies of the library, each made just before a restore |

Recordings and the file for the words are plain files in the app's own storage. A recording has the ID of its song as its name, so nothing else has to say which one belongs to a song.

- The library columns are written from the document in the same statement that saves it, so they can't drift apart.
- `revision` goes up on every save. Deleting sets `deleted_at`. With UUIDs, that is enough to add sync later without a rewrite.
- Database work runs one job at a time through a queue, because the browser preview doesn't support Expo's exclusive transactions.
- A document is validated when it is loaded. An older `schemaVersion` is upgraded by a tested function. A song that fails validation, or was saved by a newer version of the app, is reported and left untouched, never overwritten.

**Open song**
- Zustand holds the open song and its undo history. Edits use Immer and produce a new document each time, so undo is a list of earlier documents.
- Autosave runs half a second after the last change, at least every 2 seconds during constant typing, and at once when the page is left or the app goes to the background. After a failed save, the page says so, and the next change tries again.
- The undo history lasts until another song is opened, the song is changed outside the editor, or the app closes.

**Backup file**
- A backup is one versioned JSON file, sent through the Android share sheet. It holds the date, the app settings, and each song with its updated date and view settings.
- Songs the app can't read are left out of the export, and the app names them.
- Before a restore, the whole file is checked and its contents are shown. A file with a newer format, or with a song from a newer app version, is refused.
- Damaged songs in the file are named and skipped. The app then offers only Merge. A second song with the same ID in one file counts as damaged.
- Android's own automatic backup is turned off (`allowBackup` in `app.json`), because it would copy the songs to Google Drive without asking.

**Restore**

| | Merge | Replace |
|---|---|---|
| Song only in the file | Added | Added |
| Same song in both | Skipped | Kept, with the file's date and view settings |
| Same ID, different content | The file's version is added as a new song, with a new ID and "(from backup)" after its title | The file's version wins |
| Song only in the app | Kept | Deleted |
| App settings | Kept | Taken from the file |

- Two songs are the same when everything in the document is equal. The updated date and view settings don't count.
- Merging the same file twice adds nothing the second time: a "(from backup)" song is skipped when the library already has one with the same content.
- A song deleted in the app comes back under its own ID if the file has it.
- A stored song the app can't read is never replaced or deleted by a restore. If the file has a song with that ID, it is added as a new song, "(from backup)".
- A restore runs in one transaction, together with the copy made before it. If anything fails, nothing changes.
- "Undo last restore" puts the newest copy back in the same way as Replace, and keeps the state before the undo in its place.

**Your own songs**
- The songs of the `library` folder are built into the app. Without that folder, the app is built without them, and nothing in it mentions them.
- An empty library offers to add them all. The Backup page offers the ones that aren't in the library.
- A song is missing when the library has none with its ID. A song that was changed in the app is never touched or doubled. A deleted one is offered again.
- They are added as in Merge, so the settings stay, and "Undo last restore" takes them out again.
- An app file with these songs contains their full words. It is for your own phone only.

**Reminder**
- The library shows a reminder when a song has changed since the last export, and that export is more than 14 days old or was never made.
- The date only means that the share sheet was opened. The app can't know whether the file was kept, and says so.
- After Replace, the date of the file counts as the last export if it is newer.

## Phases

Finish each phase before starting the next. A phase is done when its tests pass and its check has been done on a real phone.

### Phase 0: Setup and risk checks

Solved, and described in [README.md](README.md):

- **Folder name.** The current path contains `í` (`chordíflowApp`). Android builds on Windows commonly fail on non-ASCII paths. The build therefore runs in a copy under `D:\cfbuild`.
- **Java.** The build needs Java 17, which is unpacked in `D:\cfbuild\jdk17`. Android Studio keeps its own version.
- **Downloads.** Avast re-signs web traffic, so the build uses Windows' certificate list.

Build:

- An Expo SDK 58 project with TypeScript, Expo Router and `jest-expo`.
- A release APK installed on the phone, signed with your own key. Choose the Android package name now: changing it later creates a separate app without your songs.
- **The signing key stays out of git, with a copy kept off this PC.** Without it, an update means uninstalling the app, which deletes the songs.

Three throwaway prototypes, each answering one question:

1. **Wrapping:** do chords stay above the right syllable when a long accented line wraps at a large font size?
2. **PDF:** on Android, do embedded fonts, landscape, page-break control and page numbers work? Expo's docs don't cover page numbers. If they don't work, drop them. *The font question is settled: the PDF uses the phone's own font. The rest is part of the Phase 6 check.*
3. **Touch grid:** can you place notes accurately with a thumb, and does the grid scroll smoothly?

**Done when** the APK runs on the phone. Each question is answered before the phase that depends on it: wrapping in Phase 3, PDF before Phase 6, and the touch grid with the real editor of Phase 7.

### Phase 1: Model and storage

- The schema, plus pure functions for chord shifting, transposing, chord parsing and line layout
- The SQLite tables, migrations and song repository
- A temporary test page in the browser preview for trying each of these
- Two original sample songs: one with lyrics, and one instrumental with tab and piano blocks. They are test data. The app offers your own songs instead.

**Done when** the logic tests pass, including accented text and chords at both ends of a line, and songs survive an app restart.

### Phase 2: Library, create and backup

- Library: title, artist, key, BPM and updated date, with search
- Create a song: title, artist, links, key, BPM, time signature, capo, notes and pasted text
- Pasted text with chords above the words becomes lyrics with chords, with a preview before saving
- Edit a song's details later, with the same form
- Duplicate, and delete with confirmation
- Backup and restore as described above
- Settings: dark theme (the default), light, or same as the phone, and English or Hungarian chord names

New songs are lyrics songs until Phase 7, because an instrumental has nothing to edit before then.

**Done when** you can export, uninstall, reinstall and import, and get identical songs back.

### Phase 3: Viewer

Built on the look in [design/design.md](design/design.md), which replaces the first colours on every screen.

- Lyrics with chords above the right syllable, and section labels
- Three views (Lyrics, Chords, Diagrams) and a Guitar/Piano switch
- A Display panel for text size, and to show or hide song details, section labels, lyrics, chords and chord diagrams
- Transpose by half and whole tones. Each song remembers its settings.
- Tap a chord, or the words under it, for its diagram: a fretboard with fingers, open and muted strings, or a keyboard with note names
- Portrait and landscape

**Done when** long accented lines wrap on the phone with every chord in place, which also answers the first Phase 0 question.

### Phase 4: Lyrics and chord editor

- Three modes, so that a tap always does one thing: Words, Chords and Arrange
- Words: type in lines and section names, split and join lines, add sections, and paste text with chords into an existing song
- Chords: tap a word to add a chord. Tap a chord to change, move or delete it. Chords already used in the song are one tap away.
- Arrange: move, copy and delete lines and sections, split and join sections, and copy the chords of one section to another
- The editor always shows words, chords and section names, whatever the Display panel hides
- Undo, redo and autosave

**Done when** you can enter a full song on the phone, and force-closing the app loses at most the last moment of typing.

### Phase 5: Practice

- Large text, dark by default, using the layers chosen for the song
- Autoscroll with a play button, back to the start, the length of the song instead of a speed, and an optional countdown
- A tap on the text goes on from that point
- A fixed reading guide on the screen. The line at the guide is bright with a soft gold glow, and the others are dimmed. All lines keep the same size, so the text never jumps. It marks where to read and doesn't claim to follow the music. Phase 11 adds that.
- The screen stays awake

**Done when** a full song scrolls smoothly from start to end without the screen turning off.

### Phase 6: PDF

- A PDF of one song, from the song page: as on the screen, or as lyrics, chords, a guitar sheet or a piano sheet
- A songbook of several songs, from the library, with a numbered list of songs
- A4 or US Letter, upright or sideways, one or two columns, text size, song details, section labels, and chord diagrams under the title or on the last page
- White paper, near-black text, chords in deep amber and the logo in the heading, as in [design/design.md](design/design.md)
- The fretboard and keyboard drawings from Phase 3, in colours for paper
- Page numbers
- Android's print screen for looking at the pages, printing and saving, and the share sheet

The rules are under **PDF** and **Songbook** in the song model.

**Done when** a multi-page song prints with no chord separated from its lyric line, with the phone in airplane mode.

> **Milestone: from here the app is usable every day for lyrics and chords.**

### Phase 7: Guitar tab editor

The editor replaces the Phase 0 touch grid test. If a thumb misses too often on the phone, the size of a place is changed in `src/components/step-grid.tsx`.

- `StepGrid`: a touch grid of rows and time steps. Here its rows are strings. Tap a place, then a fret number.
- Step size (1/4, 1/8, 1/16), note length, hammer-ons, pull-offs, slides, and undo
- Bars: go to one, copy, add, clear and delete. Five tunings.
- Create instrumental songs, and filter the library by song type
- Add tab blocks to any song
- Tabs in the viewer, in practice mode and in PDFs, with a layer and a "Guitar tab" PDF of their own
- Tabs typed as text in a fixed-width font on every page

The rules are under **Guitar tabs** in the song model.

**Done when** you can enter, edit, undo and print an 8-bar riff.

### Phase 8: Piano note editor

- An editor for piano notes: choose a time on the grid, then tap the keys of a piano keyboard, for the left or the right hand
- Piano notes on the Piano side of the song page and in practice mode, with only the pitches used
- The view Notes, for tabs and piano notes without words
- PDF contents: Piano notes and Full arrangement, with a line for every pitch
- An instrumental starts with a guitar tab or with piano notes

Notes are shown on a labelled grid, not as sheet music. The app doesn't play them.

**Done when** you can enter, edit, undo and print an 8-bar part for two hands.

### Phase 9: Release check

- Empty, loading and error states on every screen
- Dark mode, large system font, and one-handed reach
- A very long song in every view, in the editor and in a PDF
- Restore on a clean install, and an update installed over the previous version
- Code review for duplication and for anything that changes a song outside the editor
- Your own songs in the app, offered by an empty library
- No permission that the app doesn't need. It can't use the internet; links open in the browser, and Android does the printing and sharing.
- Version 1.0.0, shown in the settings

"Song details", duplicating and restoring are the only things outside the editor that change songs. They start a new undo history, because undoing them in the editor would change something that can't be seen there.

**Done when** all of this passes on the phone and no unfinished feature is visible.

### Phase 10: Chord charts

- A chart of chords by bars, for any song: on the song page, in practice mode, and in a PDF of one song or a songbook
- An editor: tap a bar, choose a place in it, then a chord that the song already uses or any other. Undo, redo and autosave as in the other editors.
- Bars: go on to the next one, copy, add, clear and delete
- An instrumental can start with a chart
- Song version 3. Older songs open unchanged. An app older than 1.1.0 can't open songs saved by this version, and says so.
- Version 1.1.0

The rules are under **Chord charts** in the song model.

**Done when** you can enter, edit, undo, practise and print a chart of 16 bars.

### Phase 11: Practice in real time

- Tapping along with a song once, and correcting it later from any line
- Practice follows these times. At a repeat, the text goes back by itself. An icon beside the guide skips the repeat, and an icon at the top switches going back on or off for the song.
- Faster and slower, for practising
- The current bar lights up, and the current chord too for those who choose it
- Two settings for all songs: what lights up, and repeats
- Version 1.2.0

The rules are under **Practice** in the song model.

**Done when** you can tap along with a song that has a repeated chorus, and practice then follows it to the end, with the repeat and with the repeat skipped.

### Phase 12: Metronome

- A click and a light on every beat in practice mode, switched on with an icon for each song. It follows the bars of charts, tabs and piano notes, and is steady for other songs.
- The speed is found by tapping a button in time, and can be kept in the song
- The metronome on its own page, for playing without a song
- Sound and light can be switched off, but not both
- Version 1.3.0

The rules are under **Metronome** in the song model.

**Done when** you can find the speed of a song by tapping, keep it, and practise a chart with a click that stays with its bars.

### Phase 13: Chord inversions

- Choose the lowest note of a chord in its panel, for guitar and piano. The song remembers it, and its diagrams and PDFs show it.
- A switch adds these lowest notes to the chord names, such as C/E
- More guitar shapes, by muting the lowest strings of listed ones. The usual shape has its root at the bottom.
- A switch puts the piano chords of a song close together
- Version 1.4.0

The rules are under **Guitar shapes**, **Piano keys**, **Inversions** and **Chords close together** in the song model.

**Done when** you can choose an inversion on guitar and piano, find it again after a restart, see it in the diagrams, in the PDF and, with the switch on, above the words, and practise a song with its piano chords close together.

### Phase 14: Sheet music notation

- Piano notes as sheet music, with a switch for each song, on the song page, in practice mode and in the PDF
- Note names beside the notes, as a switch
- Notes that are held over a bar line. Song version 4: older songs open unchanged, and an app older than 1.5.0 can't open songs saved by this version, and says so.
- Notes from MusicXML and MIDI files, with a preview that says what was simplified or left out
- Version 1.5.0

The rules are under **Piano notes** and **Music files** in the song model.

**Done when** you can open a MuseScore file and a MIDI file, see in the preview what was changed, read the piece as sheet music with and without note names, practise it, print it, and find everything again after a restart.

### Phase 15: Chords from a recording

- A recording from a file or from the microphone, and the chords in it, found on the phone without internet
- The lines of your words in the recording, in Hungarian and English, with repeats
- A draft with the chords above the words, corrected by tapping while the recording plays
- The recording in practice mode, also slower and faster
- Version 1.6.0

The rules are under **Recordings** in the song model.

**Done when** you can paste the words of a Hungarian and an English song, open or record the music, get the chords above the words as a draft, correct it, take it over, practise with the recording, and find everything again after a restart.

## Technical choices

| Need | Choice |
|---|---|
| App | Expo SDK 58, TypeScript, `expo-router` |
| Storage and files | `expo-sqlite`, `expo-file-system`, `expo-document-picker`, `expo-sharing` |
| State | `zustand`, `immer` |
| Validation | `zod` |
| PDF | `expo-print`, from HTML and CSS |
| Practice | `react-native-reanimated` for the scrolling, `react-native-gesture-handler` for taps, `expo-keep-awake` |
| Metronome | `react-native-audio-api` (MIT), which plays each click at a time set in advance on the phone's audio clock. The app makes the sounds itself. |
| Chord theory | `tonal` |
| Guitar shapes | `@tombatossals/chords-db` (MIT), with every shape checked by the app |
| Diagrams | SVG drawn by the app, shown with `react-native-svg` |
| Music files | `saxes` (ISC) for XML, which loads nothing from outside, and `fflate` (MIT) for compressed MusicXML. The app reads MIDI itself. |
| Sheet music | SVG drawn by the app too, with the outlines of the font Bravura (SIL Open Font License) |
| Chords from sound | The model ChordNet of ChordMini (MIT), 17 MB, inside the app |
| Lifting out the voice | Spleeter with 2 stems (MIT), 40 MB, inside the app. Without it, words in songs with a band are hardly found. |
| Words in the recording | Omnilingual ASR CTC 300M (Apache-2.0) made smaller, 367 MB, as a file of its own |
| Running these models | ONNX Runtime 1.28.0 (MIT), pinned: newer versions add a part that reports to the maker and ask for internet permission. A small module of our own in `modules/listen` uses it. |
| Tests | `jest-expo` |

- Install Expo packages with `npx expo install`, so versions match the SDK.
- The viewer and the PDF use the same line-layout function, so they can't disagree.
- PDF page size is set through width and height, and landscape swaps them. The text uses the phone's own sans-serif font, as the app does. All song text is escaped. Android prints without running scripts, so page breaks and page numbers are made with CSS alone.
- Visible characters are counted with `unicode-segmenter` everywhere, so the phone and the browser preview always agree.
- The browser preview (`npm run web`) is for development only. ChordFlow stays an Android app.
- `expo-sqlite` doesn't run in Node, so repository tests use Node's built-in SQLite behind a small adapter.
- `react-native-audio-api` can also play in the background and read more kinds of files with FFmpeg. ChordFlow needs neither, so these parts are switched off in `app.json`. They would download extra files for the build and ask for permissions.
- Work on the sound itself is written in Java in `modules/listen`, because JavaScript would be too slow on the phone. The browser preview uses the same Java code through a small helper program. What the results mean is decided in `src/listen`, in pure functions with tests.
- Look: "Stage Light", defined in [design/design.md](design/design.md). The app uses the phone's own sans-serif font.

## After V1

In this order, one at a time:

1. **Small extras:** password-protected backups.
2. **Optional sync.** Whole songs only. If two devices changed the same song, keep both copies. The app stays fully usable without an account, and nothing uploads without being asked. Sync doesn't replace backups, because deletions sync too. Choose the service then.
3. **AI, starting with one real feature:** chord suggestions for lyrics you supply. These are creative suggestions, not the original recording's chords.
4. **More from recordings:** tempo and note drafts. Chords and the times of the lines are Phase 15. Try Basic Pitch (Apache-2.0) for notes. Essentia.js is AGPL-3.0 and its npm package was last updated in 2022, so check both points before relying on it.
5. **Section labelling and instrumental transcription,** only if step 4 proves accurate enough.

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
| Placeholders for notation, audio upload and listening | Features appear when they work |
| Timestamps and confidence markers as view layers | V1 has no timing or AI data to show |
| Mock AI services, capability registry and model-management screen | Nothing to manage until a real AI feature exists |
| Welcome screen with sign-in | There are no accounts in V1. It can come back together with sync. |
| Onboarding tour | Your own songs and helpful empty states do the job |
| Fixed subagent split | Most phases depend on the one before. Agents are used where a task suits them; see [CLAUDE.md](CLAUDE.md). |
