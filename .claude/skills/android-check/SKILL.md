---
name: android-check
description: Check a ChordFlow build on the Android emulator, step by step. Use only when the user has asked for an emulator test, and after the browser preview check has passed.
---

# Check a build on the Android emulator

**The user decides when the emulator runs.** Don't start it on your own.

## Prepare

1. Build with `npm run apk -- --emulator` (about 15 minutes, in the background). Never build and run the emulator at the same time: this computer has 8 GB of memory. After the build, stop the Gradle helper, which keeps 1.5 GB: in `D:\cfbuild\app\android`, run `./gradlew.bat --stop` with the same `JAVA_HOME` and `GRADLE_USER_HOME` as [scripts/build-apk.mjs](../../../scripts/build-apk.mjs).
2. Start the emulator in the background: `<Android SDK>/emulator/emulator.exe -avd Medium_Phone_API_37.0 -memory 2048 -no-snapshot-save -no-boot-anim`. It is ready when `adb shell getprop sys.boot_completed` prints `1`.
3. Drive it with `node scripts/phone.mjs`. The steps are listed at the top of [scripts/phone.mjs](../../../scripts/phone.mjs). Save screenshots in the session's temporary folder.

Look at screenshots as well as at the texts. If the two don't agree, trust the screenshot.

## Check

1. **Start.** `start`, a screenshot after 1, 3 and 10 seconds, then `log`. Note the time of the first and of a later start.
2. **Update.** Install the previous version, add songs and change settings, then `install:` the new one over it. All of it is still there.
3. **Backup.** Export, uninstall, install, restore. The new export has the same songs as the old one.
4. **Words and chords.** Long accented lines at `font:1`, `font:1.3` and `font:2`. Every chord stands on its letter, and nothing is cut off. Set the font back to 1.
5. **Editing.** Type a song and `stop` right after the last letter. At most the last moment is lost. Then a tab of 8 bars a piano part of 8 bars and a chord chart of 16 bars: change, undo, stop, start.
6. **Practice.** Play a long song to the end. The screen stays on, and the text doesn't stutter. Then tap along with a short song that repeats its chorus, save, and play it: each line lights up when it was tapped, the text goes back for the repeat, and the skip icon passes it. "Leave" and "Discard changes" really leave the page, also with the phone's back button.
7. **Metronome.** Start it on its own page, and in practice with a chart. `log` shows no error of the sound package, and the dots move. Turn the sound off and on while it runs, press the phone's home button, and come back: it has stopped, and starts again. How it sounds is only for a real phone.
8. **Print and share** with `sh:cmd connectivity airplane-mode enable`. The print screen shows every page. Then turn airplane mode off again.

## Finish

Close the emulator that you started with `adb emu kill`. Report what was checked, what failed and what only a real phone can show.
