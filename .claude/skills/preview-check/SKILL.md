---
name: preview-check
description: Check a ChordFlow screen in the browser preview by clicking, typing, reloading and taking phone-sized screenshots. Use after changing any screen, and before telling the user that a step works.
---

# Check a screen in the browser preview

1. Make sure the preview is running: `curl -s -o /dev/null -w "%{http_code}" http://localhost:8081` prints `200`. If not, start `npm run web` in the background with its output in a log file, and wait for the address to answer. The first load takes about 30 seconds.
2. Run the steps in one command. Save screenshots in the session's temporary folder, not in the project:

   ```
   npm run preview -- open:/ "click:+1" "expect:Bm" "shot:C:/path/to/page.png"
   ```

   The available steps are listed at the top of `scripts/preview.mjs`. It reports page errors and exits with an error if a step fails.
3. Open the screenshot and look at it. A passing command doesn't prove that the page looks right.
4. To prove that something was saved, use `reload` followed by `expect:`, and then a second, separate run.

## Good to know

- Independent checks can run at the same time when each has its own `PREVIEW_PROFILE=<name>`. Two at once is enough for this computer.
- After changing `metro.config.js`, `app.json` or the packages, restart the preview server.
- The song database can be open in only one tab per browser. This tool uses its own browser profile, so it doesn't clash with the user's open tab.
- Type into fields by their accessibility label: `fill:Title=text`. `click:` finds an element by its text or its accessibility label.
- To test typing, `click:` a line and use `type:` and `key:`, which press real keys. In the editor every word is an element of its own, so click one word, not the whole line.
- The grid of the tab editor has no texts to click. Use `tap:bar-1@60,20`: 60 to the right and 20 down from the corner of that bar. A place is 40 wide and 44 high. Only bars near the screen exist, so go to one with `click:Bar 9` first.
- The library draws only the songs near the screen. Use `fill:Search songs=` before clicking a song.
- To measure something, such as speed or the place of a line, write a small script in the session's temporary folder and run it in the page with `eval:<file>`. It can return a promise.
- The browser reports when an element changes size, but not when it only moves. Don't rely on `y` from `onLayout`.
- Backups: `download:<folder>` before the export, and `upload:<file>` right after `click:Choose file`. Start with `empty` for a library without songs, like a newly installed app. `empty` deletes only this tool's own browser data.
- Check a changed screen in both themes (`theme:light`) and, for the song page, on its side: `size:915x412`.
- PDF: after `click:Preview and print`, `pdf:<file>` saves the pages as a real PDF. Edge prints with the same engine as Android, but not always the same version. The step leaves the app, so `open:` a page afterwards. Check long songs and two columns by looking at the pages, not only at the text.
- The preview can't show Android's print screen, sharing, or touch accuracy. Those need a phone.
