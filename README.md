# Cue

A line-learning app for actors. Paste or open a script, pick your character, and drill your lines against their cues. Built as a Mac app (Tauri) on a Vite + React + TypeScript + Tailwind front end. Everything stays on your Mac: no accounts, no server.

## What it does

- **Import** a script by pasting text or opening a PDF or .txt. Speakers are detected in three formats (`NAME: line`, `NAME. line`, and `NAME` on its own line); stage directions in brackets/italics markers and `Enter`/`Exit` lines are kept separate; `Act`/`Scene` headings split the script into scenes.
- **Review** what was detected: line counts per character, merge characters (with suggestions like BOTTOM / Bottom), rename, give a line to someone else or make it a stage direction, join split lines, edit text, and split, join or rename scenes.
- **Notes on any line** (blocking, intention, reminders). For a script opened from a PDF, **Save notes to PDF** writes them onto the PDF as real annotations (in the Mac app, onto the file you opened; in a browser, as a downloaded copy). Reopening that PDF brings the notes back.
- **Practise** as one or more characters, over one scene, a range, or the whole play, with stage directions on or off:
  - **Cue**: see the cue, say your line, reveal it, mark ✅ Got it / 🟡 Shaky / ❌ Missed
  - **First letters**: starts on the first-letter hint
  - **Type it**: type the line, get a word-by-word diff and accuracy %
  - **Say it**: speech recognition, scored the same way (falls back to typing where it isn't available)
  - **Weak lines**: only shaky/missed lines, with spaced repetition; misses come back a few lines later
  - **Run the scene**: everyone else's lines read aloud (choose voice and speed), pausing for yours; auto-advance optional; timed, with best times kept
- **Hint ladder** everywhere: hidden → first letters → first few words → full line.
- **Progress**: every rating saved per line, per-scene progress bars, streak and lines-today counters.

### Keyboard

| Key | Action |
|---|---|
| Space | Reveal (Run the scene: I've said it / start) |
| H | Next hint level |
| 1 / 2 / 3 | Got it / Shaky / Missed |
| Enter | Accept the suggested rating (Type it / Say it) |
| ← / → | Previous / next line |
| N | Note on this line |
| P | Pause / resume (Run the scene) |
| Esc | Back to setup |

## Develop

```sh
npm install
npm run dev        # web version at http://localhost:5173
npm test           # parser, script editing and engine tests
npm run build      # static build in dist/
npm run tauri dev  # the Mac app (needs Rust; see src-tauri/README-mac.md)
```

## Layout

- `src/lib/` parser, script editing, practice queues, storage (IndexedDB), file/PDF glue
- `src/screens/` library, import, review, setup, practice, run the scene
- `src/engines/` UI-free logic: hints, scoring, spaced repetition, speech, PDF import/export
- `src/platform/` file access for the Mac app and the browser
- `src-tauri/` the Mac app wrapper; build steps in `src-tauri/README-mac.md`

Sample scripts are public-domain Shakespeare.
