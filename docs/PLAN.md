# Plan and trade-offs

## Why this use case
Opportunity deadlines are the thing I keep getting wrong: many tabs, many forms, two dates per event (when registration closes, and when the event happens). A voice agent suits it because the input is short, spoken sentences and the useful output is a calendar entry I will actually see.
*(Edit this paragraph into your own words and your own reasons before you submit.)*

## Why rules and not an LLM
- Explainable: I can show on a screen share exactly why "25 dec" became 25 December.
- Testable: 45 automated tests; the lab reports accuracy on fixed sentences.
- Free and offline: no keys, no rate limits, nothing to leak.
- Cost: weaker on odd phrasing. An LLM could be added later behind the same `extractItems()` interface for sentences the rules fail on, with the rules still checking dates.

## Design choices
1. **Two dates, two meanings.** "Last date" and "event day" are different items. If the sentence does not say which, Kedu asks.
2. **Confirm before save.** Spoken numbers are easy to mishear, so nothing is stored without a yes.
3. **Never guess an impossible date.** "31 Nov" gets "that date does not exist", not 1 Dec.
4. **Year guess is double-checked** when it lands almost a year away.
5. **Scam flags** (fee, WhatsApp-only, free-mail HR, guaranteed job, no interview, ID or bank details) are shown with the read-back, not hidden in a settings page.
6. **Reminders match how I work**: a daily reminder for N days before, plus one an hour before.

## What I chose not to build
- Accounts, a server, sync across devices.
- Reading emails or web pages for deadlines (privacy and scope).
- An LLM fallback (see above).
- Proper time zones.
- Push notifications (the .ics file hands reminders to the phone's calendar instead).

## What changes for 1,000 users instead of one
- Speech recognition: each user's browser does it, so no server cost, but accuracy varies by device and accent. I would collect opt-in failure logs (the Test session tab already produces them) to see which phrasings fail.
- Storage is per browser. Sync would need accounts and a database.
- The parser rules would need a bigger test set per language (Hindi, Telugu, Tamil script).
- The Google Calendar link and .ics export are stateless, so they scale as they are.

## Where it most often goes wrong
Speech recognition turning "25 December" into something else, and sentences with two dates where the role is unclear. Both are handled by asking, but asking too often is annoying. See `docs/FAILURE_LOG.md`.

## One more week
Measure Tamil recognition with several real speakers; add an LLM fallback with the rules as a checker; notifications; a shared "team deadlines" view.
