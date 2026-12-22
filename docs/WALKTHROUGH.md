# Understand every file (for the live screen share)

They may ask you to change something live. Know these entry points.

| They might ask | Where | What to change |
|---|---|---|
| "Make the default reminder 3 days" | `js/lib/store.js` (`leadDays: 5`) and `index.html` (`selected`) | the number |
| "Add a new scam signal" | `js/lib/parser.js`, `FLAG_RULES` | add `['code', /regex/, 'advice']`; add a test in `tests/parser.test.mjs` |
| "Support another phrase like 'day after tomorrow'" | `js/lib/dates.js`, relative-words section of `parseDate` | add a case returning `addDays(today, 2)` |
| "Add a new kind, e.g. 'workshop'" | `js/lib/parser.js`, `KIND_RULES` | add a regex line |
| "Why did it ask me that?" | `js/lib/dialogue.js`, `nextQuestion()` | questions are asked in this order: name, date, year check, past check, role |
| "Why 11:59 PM?" | `js/lib/dialogue.js` `itemDue()`, `js/lib/ics.js` | default when no time is said |
| "Change reminder hour from 9 AM" | `js/lib/ics.js`, `reminderHour` | the number |
| "What happens at 1,000 users?" | `docs/PLAN.md` | read the section |

## The flow of one sentence
`app.js handle()` → `dialogue.js respond()` → `parser.js classify()` (what do you want?) → `extractItems()` (split → time → date → name → role → flags) → `nextQuestion()` (anything missing?) → confirm → on "yes" an effect `{type:'save'}` → `store.save()` → `render()`.

## Run one test and read it
`node --test tests/dialogue.test.mjs` then open that file; the first test is the whole story in 8 lines.

## Things to be able to say honestly
- Claude Code wrote most of the first version; you must be able to read and change all of it.
- Which parts you tested yourself, and which only automated tests covered.
- Speech recognition was not tested in the build environment; only the typed path and a mocked microphone were.
