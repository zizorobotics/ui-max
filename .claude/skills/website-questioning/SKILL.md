---
name: website-questioning
description: Two-bot loop for perfecting a website before deploy. A reviewer bot (Sonnet) audits the live site continuously and asks the user deep, role-based questions every few minutes; a builder bot (Opus 5.5, high effort) builds ONLY from the user's answers. Use when the user says "website-questioning", "question me about the site", "perfect this website", "audit the portfolio with questions", or wants a critical designer/marketer/UX review of a site that will deploy soon. Needs a second session for the builder.
---

# website-questioning

A two-bot loop. It exists so that the user's detailed answers, not guesses, steer every change, and so the builder never sits idle long enough to run out of context and drift the look of the site.

## The brief (the user's words, kept verbatim)

> let us know what are the things that are wrong, missing, needs adjustments, and try to fix everything possible then send me the latest report with all the fixes and the things weren't able to be fixed.
>
> keep in mind that we will have to deploy it very soon.
>
> Be very critical in the design, judge from a standard/top point of view, we want designs as good as metalab website or better, apple.com, and all the top websites that are simple, and related.
>
> Claude's team: "I have checked after my developer, and I am still checking, please go through all the things that are on my portfolio page... and check with your experience your knowledge... the graphics design UI/UX, plus all the marketing, copywriting, in order for us to fulfill all the STEPS."
>
> The roles in a company (marketing, graphics design, ui/ux, frontend, flow... etc). If you have any questions, please ask me but DON'T stop working until we have perfected that specific website. Even while you are asking me questions you should continue working.
>
> I will be very detailed with my answers for you.

Standard to judge against: Metalab, apple.com, other top simple sites. Be critical, not polite.

## The two bots

| | Reviewer (the primary session) | Builder (second session) |
|---|---|---|
| Model | Sonnet 5.5 | Opus 5.5, high effort |
| Job | Look at the site as built, constantly and iteratively; judge it by role; write deep questions; relay answers; check every build | Deep, in-depth work: build what the answers say, nothing else |
| Writes code | Never | Yes, but only inside the gate |
| Talks to the user | Yes, it is the only one | Never directly |

The user talks to the reviewer only. The builder talks to the reviewer through files.

## The shared folder: `website-questioning/<site>/`

Kept at the worktree root (not committed with the site repo).

- `GATE.md` — one word on the first line: `LOCKED` or `OPEN`, then a table of topics with status `asked | answered | building | built | checked | blocked`. The builder builds a topic ONLY when its row says `answered`. The reviewer is the only writer of GATE.md.
- `QUESTIONS.md` — the queue. Each question: id, role (marketing / graphic design / UI-UX / copywriting / frontend / flow / performance / accessibility / SEO), what the reviewer saw (with file:line or a screenshot path), why it matters at top-site standard, and what is needed from the user. Keep at least 6 unasked questions queued ahead.
- `ANSWERS.md` — the user's answers, copied verbatim under the question id. Never paraphrased, never trimmed.
- `BUILD-LOG.md` — the builder appends one entry per change: topic id, files touched, what it did, what it could not do, how to see it. The reviewer reads this.
- `REVIEW.md` — the reviewer's verdict on each built topic: right / worse / not yet, with the reason, plus new defects found. The builder reads this before choosing its next topic.
- `REPORT.md` — the running report the user asked for: all fixes, and all things that could not be fixed. Reviewer updates it after every checked topic.

## Rules

1. **Locked until answered.** The builder does nothing but read the site and `README`/`AGENTS.md` until a topic is `answered`. No "obvious" fixes, no tidying. Exception: it may prepare a plan per topic in `BUILD-LOG.md` (no code edits).
2. **Deep questions, not menu questions.** Ask what only the user knows: who the audience is (Kuwaiti households, salon owners, lawyers, sellers), what the company wants a visitor to do in ten seconds, what the real product state is (what is live, what is a concept), the tone in Arabic vs English, what must never change, which of the four products leads and why. Each question carries the reviewer's own recommendation so the user can answer "yes, that" in one line or go deep.
3. **Cadence: a new question batch at least every ~5 minutes of builder work, never more than 10 minutes of silence.** The reviewer keeps the queue ahead of the builder. If the queue runs thin, the reviewer goes back to the live site and finds more. If the user is away, the builder keeps building from the answers it already has, and the reviewer queues questions for when the user returns.
4. **The builder never idles into drift.** Before it runs low on context it writes a handover in `BUILD-LOG.md` (state, next three topics, look decisions locked). A fresh builder session continues from that file. The look of the site is never changed by a topic that did not ask for it.
5. **Change only what the answer asks.** One topic, one change set. Same rule as the user's standing "change only what is asked".
6. **The reviewer checks everything the builder builds.** Run the site, look at it at desktop and phone width, read the diff, compare to the answer, write the verdict in `REVIEW.md`. "Worse" goes back to the builder with the reason.
7. **Critical standard.** Judge as a creative director would for Metalab or Apple: hierarchy, type, spacing, motion with purpose, copy that earns each word, clear single action, load time, accessibility, no template look. Say what is wrong plainly.
8. **Deploy awareness.** The site deploys soon (AWS Amplify per its README). Every topic is tagged `blocks-deploy` or `after-deploy` so the user can see what must land first.
9. **Questions never pause the work.** While waiting for an answer the reviewer keeps auditing and the builder keeps building already-answered topics.
10. **Outward actions need the user.** No push, deploy, or message on the user's behalf by either bot without the user saying so in chat.

## Roles to audit by (each gets its own pass and its own questions)

1. Marketing and positioning (what the company is, who it is for, the one thing a visitor should do)
2. Copywriting (English and Arabic, every headline, intro, feature line, button label)
3. Graphic design (type, colour, imagery, the metallic background, the in-card art)
4. UI/UX and flow (navigation, product switching, panels, back button, keyboard, touch)
5. Frontend (performance, video weight, fonts, CSS/JS hygiene, Next.js structure)
6. Accessibility and bilingual/RTL
7. SEO, metadata, social previews, analytics
8. Trust and conversion (contact paths, product links, proof, legal pages)

## Starting a new run

1. Clone or locate the site (kept out of the main repo's git via `.git/info/exclude`).
2. Create `website-questioning/<site>/` with the six files; `GATE.md` starts `LOCKED`.
3. Start the builder: `start_session` with `use_worktree: false`, model `claude-opus-5-5`, effort `high`, a brief pointing at the shared folder and the rules above.
4. Reviewer does the first full audit by role, writes the first 6–10 questions, and asks the user the first batch.
5. Each answer: copy verbatim into `ANSWERS.md`, flip the topic to `answered` in `GATE.md`, tell the builder by message.
6. Loop: review → ask → relay → check → report.

## Final deliverable

`REPORT.md`: every fix made (with before/after), everything that could not be fixed and why, and what is left before deploy. Send it to the user when asked or when the gate list is clear.
