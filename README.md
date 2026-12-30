# ChordFlow

A private, offline Android app for song sheets: lyrics with chords, guitar tabs, piano notes, chord charts, practice with a metronome, and PDF export. Piano notes can be shown as sheet music, and opened from MusicXML and MIDI files.

[PLAN.md](PLAN.md) says what is being built and in which order. [CLAUDE.md](CLAUDE.md) has the working rules.

## Set up

You need Node.js 22.13 or newer, the Android SDK (`ANDROID_HOME` set), and Java 17 for building the APK.

```
npm install
```

## Everyday commands

| Command | What it does |
|---|---|
| `npm run web` | Browser preview at http://localhost:8081, updated as you edit |
| `npm run check` | Runs the type, style and logic checks together |
| `npm run preview -- open:/ shot:page.png` | Clicks through the preview and takes screenshots. The steps are listed in [scripts/preview.mjs](scripts/preview.mjs). |
| `npm run starter` | Rebuilds [the starter library](starter/chordflow-starter-library.json) from the text files in [starter/songs](starter/songs). Add it in the app with Settings → Back up and restore → Choose file → Merge. |
| `npm run library` | Does the same for your own songs: `library/songs` becomes `library/chordflow-my-library.json`. |
| `npm run apk` | Builds a signed APK for a phone |
| `npm run apk -- --emulator` | Builds a signed APK for the Android emulator |

APKs are saved in `dist/`.

**Don't share or publish an APK that you built with the `library` folder.** The songs of that folder are built into the app, with their full words. Without the folder, the app is built without them.

The browser preview is for following progress. Its songs are saved in that browser only, and the database can be open in one tab at a time. It prints with the browser's own print window. It can't show Android's print screen, sharing, or how the touch grid feels under a thumb, so each phase is still checked on a phone.

## On your phone

1. Before an update, export a backup: Settings → Back up and restore → Export backup. Keep the file outside the phone.
2. Copy `dist/chordflow-<version>-arm64-v8a.apk` to the phone and open it there. Android asks once whether this source may install apps.
3. Your songs stay when a newer version is installed over an older one. Uninstalling deletes them.
4. On the first start, the empty library offers to add the songs of your `library` folder.

What to try there, because only a hand and a music stand can tell:

- Does your thumb hit the right place on the tab grid, and the right piano key?
- Can you reach the buttons at the bottom with one hand?
- Can you read the practice text from the music stand, and does the screen stay on to the end of the song?
- Tap along with a song that you play on another device. Does practice then keep up with it, and is the jump back to a repeated chorus easy to follow?
- Is the metronome loud enough, does the click feel even, and does it come together with its light and with the bars of a chart? Try the phone's speaker, and your headphones. Headphones without a cable play every sound a little late.
- Does music from another app go on while the metronome runs?
- Are the chosen chord shapes easy to grip? Some come from a listed shape with its lowest strings muted, and only a hand can tell whether that works.
- Does everything still fit with the font size that you use on the phone?

## How the APK build works

Android builds on Windows fail on folder names with accented letters and on very long paths. `npm run apk` therefore copies the project to `D:\cfbuild\app` and builds there. Edit only the project itself, because the copy is overwritten every time.

During the build, Java uses Windows' certificate list. Avast scans web traffic with its own certificate, and without this setting every download fails with "PKIX path building failed".

The metronome's sound package runs a small script during the build, which needs Git for Windows in its usual folder, `C:\Program Files\Git`.

Java 17 is expected in `D:\cfbuild\jdk17`. The options at the top of [scripts/build-apk.mjs](scripts/build-apk.mjs) change these locations.

## Signing key

The key is in `chordflow-signing` in your Windows user folder, not in this project. **Keep a copy of that folder somewhere other than this PC.**

Android installs an update only if it is signed with the same key. Without the key, the app has to be uninstalled first, and that deletes the songs on the phone.

`signing.json` in that folder names the key file and holds its password:

```json
{
  "storeFile": "chordflow-release.keystore",
  "storePassword": "...",
  "keyAlias": "chordflow",
  "keyPassword": "..."
}
```
