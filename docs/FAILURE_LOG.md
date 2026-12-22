# Failure log

## A. Found while building (by automated tests and browser checks)
These are real and were fixed or kept visible. They were found by testing the code, **not** by a human user.

| # | What broke | Cause | What was done |
|---|---|---|---|
| 1 | "25-12-2026" returned no date | number-word normaliser replaced every hyphen with a space | split hyphens only between letters; test added |
| 2 | Names like "Round one" could become "Round 1" | number words were converted everywhere | convert only inside a date or time context |
| 3 | Tamil "சரி" (yes) was not recognised | `\b` word boundary does not work for Tamil script | Unicode-aware lookahead; test added |
| 4 | "Codework internship they asked me to pay fee" became the item name | filler words stayed in the name | stop-word list extended |
| 5 | Mobile layout overflowed sideways | grid column had `min-width:auto` | `minmax(0,1fr)` and a narrow-screen rule |
| 6 | Interview with no time showed "by 11:59 PM" | default cutoff applied to events too | shown only for deadlines |
| 7 | Gibberish like "asdf qwer" is treated as an item name and Kedu asks for its date | no dictionary to tell names from noise | **not fixed**: Kedu asks, never saves a guess; "cancel" drops it |
| 8 | "the week after next friday" resolves to next Friday | parser has no "week after next" rule | **not fixed**: shown in the Reliability Lab |
| 9 | Speech-recognition noise at 30% drops accuracy a lot (see lab) | rules are exact | **not fixed**; this is the case for an LLM fallback |

## A2. Found by Kaushik testing the live site with his voice (22 Dec 2026)
| # | What broke | Cause | What was done |
|---|---|---|---|
| 10 | Said "HUX AI registration closes 25 December". Chrome heard "H u x a i application Clauses 25th December". Kedu read back the name as "H u x Clauses". Date and role were right. | The recogniser spelled the acronym as separate letters and misheard "closes" as "clauses"; the parser left both in the name. | Join runs of single letters into one word and map "clauses/clothes" to "closes". The name still reads "HUXAI", not "HUX AI", so the user fixes it with "call it HUX AI". Not fully solved. |

## B. Found by a real person
*(Fill this in from the Test session tab after someone else has actually used it. Do not write anything here that did not happen.)*

- Tester:
- Date:
- What they tried:
- What went wrong:
- What I changed:
- What they said in their own words:
