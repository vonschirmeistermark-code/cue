# Engines

UI-free logic for Cue. Plain inputs in, plain JSON out; no React, no storage.

| Module | What it does | Main exports |
|---|---|---|
| `text.ts` | Word tokenising, ignoring case and punctuation | `tokenize`, `normaliseWord` |
| `hints.ts` | Hint ladder: hidden → first letters → first few words → full | `hintAt(text, level)`, `nextHintLevel`, `firstLetters`, `firstWords`, `hiddenMask`, `HINT_LEVELS` |
| `scoring.ts` | Word-by-word diff and accuracy % for Type it / Say it | `scoreAttempt(expected, actual)`, `ratingFromAccuracy` |
| `srs.ts` | Spaced repetition, weak lines, scene progress, streaks | `reviewLine`, `dueLines`, `weakLines`, `requeue`, `sceneProgress`, `practiceStats`, `lineStatus` |
| `speech.ts` | Text-to-speech and speech recognition wrappers with fallback | `createTTS`, `createRecognizer`, `recognitionErrorMessage`, `bestAlternative` |
| `pdf/` | PDF text import, notes written back as real PDF annotations | `importPdfText`, `exportAnnotatedPdf`, `readCueNotes`, `matchLinesToPdf` |

## Usage sketch

```ts
import { hintAt, scoreAttempt, reviewLine, dueLines, requeue } from '@/engines'

hintAt(line.text, 'letters')                  // "T b, o n t b"
const r = scoreAttempt(line.text, typed)      // { accuracy, words: [{ word, status, said? }] }
progress[line.id] = reviewLine(progress[line.id], 'shaky', Date.now(), line.id, { accuracy: r.accuracy })
const queue = dueLines(myLineIds, progress, Date.now())          // or weakLines(...)
nextQueue = requeue(queue, rating)            // missed returns after 3 lines, shaky after 6
```

`scoreAttempt` word statuses: `match`, `close` (typo / near miss, half credit), `wrong` (with `said`), `missing`, `extra`.

## Speech on the Mac app

Text-to-speech uses `speechSynthesis`, which works in the Tauri macOS webview. Web speech *recognition* is unreliable inside WKWebView, so `createRecognizer()` reports `supported: false` there and Say it should fall back to Type it using `recognitionErrorMessage`. The `Recognizer` interface has a `backend: 'native'` slot for a future macOS `SFSpeechRecognizer` bridge.
