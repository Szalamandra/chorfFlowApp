# ChordFlow

A private, offline Android app for song sheets, practice and PDF export. Built with Expo and TypeScript.

Read [PLAN.md](PLAN.md) before starting work. It defines the song model, the phases and what is out of scope. [design/design.md](design/design.md) and its mockups define the look; where `PLAN.md` says something else, `PLAN.md` wins. The files in `docs/archive/` are superseded, so don't build from them.

## Rules

- Work on one phase at a time. Don't start the next until the current phase's "Done when" check passes, and update the status line in `PLAN.md` when it does.
- End every step with something the user can see or try in the browser preview (`npm run web`), even when the work is mostly invisible.
- Run `npm run check` after each step. It must pass.
- The song document is the only source of truth. Views, PDFs and database columns are derived from it. Hiding or transposing never changes it.
- Change songs only through the editor's update functions, so that undo and autosave always work.
- Changing the song schema needs a new `schemaVersion`, an upgrade function and a test. Old backups must still import.
- Keep music logic (chord shifting, transposing, parsing, layout) in pure functions with tests, outside components.
- Core features must work in airplane mode, without an account.
- No visible placeholders. A feature appears in the app when it works.
- Never invent musical data. If a fingering or timing isn't known, say so in the app.
- Keep the signing key, passwords and API keys out of the project folder. If a tool needs one inside it, add it to `.gitignore` in the same step.
- No lyric scraping, stream ripping, DRM circumvention, or Spotify or YouTube downloads.
- Install Expo packages with `npx expo install`.

## Working style

- **Git belongs to the user.** Don't stage, commit, push, branch or clone, and don't ask about it. Use plain file moves, not `git mv`. Keeping `.gitignore` correct is still your job.
- **Skills:** use an existing skill when it fits. When the same multi-step job comes up a second time, or clearly will, create a project skill for it in `.claude/skills/`. No need to ask first.
- **Agents on a cheaper model:** when a task is self-contained and easy to check, give it to an agent on a smaller model. Examples are running tests and summarising failures, searching the code, or writing test cases from a finished spec. If the task repeats, create the agent in `.claude/agents/`. No need to ask first.
- Keep the song model, architecture decisions and hard bugs in the main session. Check an agent's result before relying on it.
- Create a skill or agent only when there is real work for it, and update or remove it when it goes stale. Mention new ones in the phase report.

## After each phase

Report what was built, what was tested and how, what remains, and any risks. Say clearly if something was not tested on a real phone.
