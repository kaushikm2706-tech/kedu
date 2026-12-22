# Kedu: say your deadlines, never miss one

A browser voice agent for students who chase many opportunities at once. You say deadlines the way you would tell a friend. Kedu asks what is missing, tells apart the **last date to register** from the **event day**, warns about scam signs, reads it back, saves only after you say yes, and exports calendar reminders (a daily one for N days before, plus one an hour before).

No API keys, no server, no build step. Speech uses the browser's Web Speech API (Chrome or Edge). Typing always works.

## Run it
```bash
cd kedu
python3 -m http.server 8000      # or: npm run serve
# open http://localhost:8000 in Chrome   (add ?now=2026-12-21 to freeze the clock for demos)
npm test                          # 45 tests, Node 20+, no dependencies
```
`localhost` counts as a secure origin, so the microphone works. For a public link, host the folder on GitHub Pages or Vercel (HTTPS is required for the mic).

## Try saying
- "HUX AI registration closes 25 December, and Zoho hackathon is on 3 January"
- "TCS interview naalaikku" · "Infosys exam 25 January at 10 am"
- "what is due this week?" · "mark HUX done" · "change HUX to 26 December" · "undo" · "export my calendar"

## How it works
| File | Job |
|---|---|
| `js/lib/dates.js` | Dates and times from words: "25 dec", "next friday", "in three days", Tanglish "naalaikku", Tamil script. Impossible dates (31 Nov) are reported, never fixed silently. |
| `js/lib/parser.js` | Splits a sentence into items, finds name, kind, role (deadline or event), scam flags, intents, yes/no, fuzzy name matching. |
| `js/lib/dialogue.js` | The conversation state machine: ask, confirm, edit, pick. A pure function, so it is testable without a browser. |
| `js/lib/ics.js` | Calendar file with alarms, Google Calendar link, CSV. |
| `js/lib/priority.js`, `store.js` | Urgency levels; localStorage with a small undo history. |
| `js/lib/lab.js` | Reliability Lab: 25 fixed sentences, optional ASR-noise injection, a list of misses. |
| `js/speech.js`, `js/app.js` | Microphone, speech output, screen. |

The "AI" here is deliberately rules, not a model: every decision can be read, tested and changed. See `docs/PLAN.md` for why and for the trade-offs.

## Honest limits
- The speech recognition is the browser's. In Chrome the audio goes to Google to be transcribed. Tamil accuracy depends on the device and was **not** measured here.
- Rules cover common phrasings. See the failures listed in `docs/FAILURE_LOG.md` and in the Reliability Lab.
- No time zones; reminders use the phone's local time. Data lives in this browser only (use Backup).
- The scam check looks for patterns. It cannot prove a company is real.
