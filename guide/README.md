# The Guide — mindicraft's zero-to-one guide of human civilisation

How to build anything and everything from scratch: planting food, starting a
fire, making soap, raising a home. Plain words, free, no gate. This folder is
the whole thing — content, builder, and site.

## The pieces

- `tree.json` — the map: every domain and guide, with prerequisites (`needs`).
  This is the tech tree of civilisation.
- `patterns.mjs` — a pure projection of that same tree at domain scale, with a
  reachability-preserving backbone, the reading path ending at the Plant a
  village guide, and five project-authored care questions. It never becomes a
  second guide graph, a learner score, an endorsement, or an authority grant.
- `cognition.json` + `cognition.mjs` — a reviewed, strictly validated map of
  dated AI capability observations across nine independent dimensions, with
  task-bound human comparisons and visible evidence gaps.
- `cognition-review.json` + `cognition-review.mjs` — the exact-byte review
  receipt and publication brake for the cognition edition.
- `content/<lang>/<domain>/<slug>.md` — one markdown file per guide per
  language (`en`, `zh`, `yue`, `es`). Slugs stay English in every language so
  links never break.
- `langs.json` — the words the site itself uses, per language.
- `frontiers.json` + `frontiers.mjs` — a reviewed shelf of honest unknowns,
  strict validation, and deterministic finite-walk selection.
- `remedies.json` + `remedies.mjs` — a reviewed medicine-lineage shelf with
  claim-level sources, exact relationship types, evidence limits, exposure,
  safety, and explicit non-substitution boundaries.
- `healing-arts.json` + `healing-arts.mjs` — fourteen source-bound records and
  living contexts of healing, pharmacy, alchemy, material craft, and knowledge
  authority, kept strictly non-operational.
- `medical-review.json` + `medical-review.mjs` — the exact-byte review receipt
  and build brake for both medical catalogs. Any source change stops the public
  build until its full claim, evidence, safety, and citation context is reviewed
  and deliberately re-pinned.
- `wildfire.json` + `wildfire.mjs` — reviewed evacuation, smoke, return,
  recovery, rebuilding, practical-help, and official regional routes. The pure
  validator closes every source reference and rejects unsafe or stale editions.
- `wildfire-review.json` + `wildfire-review.mjs` — an exact-byte emergency
  review receipt with a due date. Any wording or source change stops the public
  build until the whole affected safety context is reviewed and re-pinned.
- `wildfire-reading.mjs` — what a reader meets on the wildfire page and in its two
  text files, in order. The build reads them back and stops at any difference.
- `wildfire-sign.mjs` — the command a person runs after reading a changed
  wildfire edition. It shows the changes and writes the receipt.
- `power-cut.json` + `power-cut.mjs` — a power cut at home, in all four
  languages: its rules, its page, its plain text and its data. Every line names
  its sources and who has to confirm it.
- `power-cut-review.json` + `power-cut-sign.mjs` — who signed which exact bytes,
  and until when. Without a signature that fits, the book is built without this
  shelf.
- `review-sign.mjs` — what the two signing commands share.
- `season.json` + `season.mjs` — the season ahead: one dated, sourced outlook
  at the top of each home page, with a check date no more than 45 days after
  the official outlook it rests on. After that date it comes down by itself.
- `learning-system.mjs` — the pure, deterministic learning rules: local state,
  E–S craft ranks, levels, XP receipts, chosen quests, ready guides, and strict
  import validation. It performs no browser, file, clock, or network work.
- `learning-door.mjs` — all a page carries of the System while it is quiet: one
  look at the reader's own switch. The layer below loads only when it is on.
- `search.mjs` + `search-words.json` — the search on the home pages and the
  Castle map, and the everyday words that lead to a guide (toilet for the
  latrine). The build writes the tested functions into the pages.
- `learning-ui.mjs` — the optional browser layer for book pages: three-part
  study reflection, local binder, quiet mode, export/import, erase, and undo.
  It sends no learner state anywhere.
- `card-data.mjs` — the field card as data: which heading holds what you need,
  the steps, the warnings and the rest, with the shelf mark and edition code.
- `offline.mjs` + `offline-words.json` — the pages, the plain text and the
  bundle for reading without a connection, and all their words in four
  languages, the privacy page included.
- `offline-ui.mjs` — saves the book in the browser when the reader presses, and
  renews or removes it.
- `sw.mjs` — the service worker that opens the saved copy. It writes nothing.
- `sw-off.mjs` — the worker that takes every saved copy away, and then itself.
  The build puts it in the place of `sw.mjs` when saving is switched off.
- `xenia-worker.js` — the thin worker in front of the static files: JSON at a
  page's own address, typed refusals, the season and the reviews of the two
  emergency shelves on the day they are read, and the public margin.
- `build.mjs` — turns all of the above into a static site in `dist/`.
- `style.css` — the one stylesheet.
- `emblems.mjs` — the drawn emblem of each shelf and of the rooms that had an
  emoji: one grid, one line, one accent, written into the pages. A new shelf
  needs a drawing here before the build will run. `tree.json` keeps its emoji
  for agents and older clients; `brand/CREDITS.md` names the maker.
- `dist-folder.mjs` — empties `dist/` before a build and names it after one, and
  stops a release from a trial copy.
- `../index/castle-*.json` — generated map cards for the Castle shelf. They
  contain titles, short descriptions, links, and pinned provenance, never full
  room or word-brick bodies.

## Build and deploy

```sh
cd guide
npm ci
npm run verify
```

`npm ci` is needed once: it installs the pinned `marked` (markdown -> HTML).
`npm run verify` runs the tests, builds `dist/`, then checks every shelf in it.

```sh
npm run release
```

`npm run release` does the same, and deploys only if all of that passed.

Release from `main`, with the signed receipts committed. The name after
`--branch=` in the `release` script must be the production branch shown in the
settings of the Pages project. `main` is expected there, but nobody has checked
it yet: look before the first release, and correct this line. (Cloudflare may not
show that setting for a project that is only uploaded to. Then look which branch
stands beside the last production deployment.) Any other branch goes to a preview
address: wrangler still says that the deployment is complete, and the live site
does not change. So look at the live site afterwards.

Release only from a clean checkout of this repository, never from a preview
folder: previews carry pretend signatures and pass every check. `release` stops
when a review receipt says `LOCAL PREVIEW` or is not committed, when any change to
a tracked file is not committed, and when the folder is not on `main`. `verify`
does not ask, so a preview can still be checked.

`verify` and `build` take the last `dist/` away first, and a new one gets that
name only when it is whole. When a check after the build fails, `verify` takes it
away again. So a build that stops or fails, for a review that ran out or for any
other reason, leaves nothing to deploy, and a page that left the book does not
stay in it. `dist-folder.mjs` deletes only those two folders, and stops if one is
a link or holds something else.

`verify` also proves the learning contract, patterns view, and cognition map: all four
languages receive the same controls, every guide remains ordinary readable
HTML, the graph portion of the pattern JSON exactly matches `tree.json`, and
each care question is pinned to the exact English guide bytes reviewed for it.
The large drawing has a complete plain-language equivalent, medical and
Frontier pages load no learning client, the Surface manifest remains within its
eight-resource bound, and the browser script has no write request, bearer,
telemetry, timer, notification, or unsafe HTML sink.

It also runs the scripts. `test/verify-scripts-build.mjs` opens every finished
page in a stand-in for a browser (`test/stand-in-page.mjs`, plain Node, no
dependency) and uses each control once: the search, the night switch, the
season's date check, the print button, the margin box and the Castle map. A
script that does not parse, or that misspells a name, stops the verify. The
stand-in knows only what the pages use today. When a script asks it something
new, it stops and says what is missing: add that there.

### If a release is bad

1. In the Cloudflare dashboard open the `mindicraft` Pages project, then
   **Deployments**. In the menu beside the last good production deployment choose
   **Rollback to this deployment**. The live pages are right again.
2. Open https://mindicraft.com/sw.mjs. If it is a 404, that release is older than
   the saved copy. Readers who saved the bad book still have it, and read it
   whenever their connection fails. Do not leave it so: the same day, release a
   mended edition, or one with `SAVING` at `false` (see *Taking the worker back*).
3. A mended edition does not change a saved copy until its reader presses renew.
   If a saved line could hurt someone, release with `SAVING` at `false`: that
   removes the copies.

## How the pieces connect

`/patterns/` draws the existing prerequisite graph at domain scale and places
five open care questions beside existing Living Together guides. The questions
keep standing apart from contribution, hearing apart from understanding,
settlement apart from repair, shared access apart from compulsory obligation,
and inherited knowledge apart from inherited rules. They do not claim that a
guide passes. `/api/patterns.json` carries the exact derived counts, source
digest, full cross-domain joins, readable backbone, village reading path, care
questions, and claim limits. `/api/tree.json` remains the canonical record of
declared links.

The domain-scale reduction expects cross-domain links to remain acyclic. If a
future guide change makes that projection fold back on itself, the build stops
so the drawing and its reduction can be reviewed instead of silently lying.

The page is static and works without JavaScript. It adds no account, learner
state, score, write route, tracking identifier, or automatic action. Its
reference shapes link to Castle Gate; no Castle source text is copied into
Mindicraft.

The build also derives `robots.txt` and `sitemap.xml` from the finished human
HTML pages. New chapters and shelves therefore join public discovery without a
second route list. `robots.txt` closes nothing: the same file would turn away
the agents that `/agents/` invites into `/api/` and `/margin`. The worker sends
`x-robots-tag: noindex` on those two instead, and on the files behind the saved
copy and the plain text, so search engines list the pages and not the raw data
behind them.

## The AI cognition map

`/cognition/` is a separate English shelf over `cognition.json`.
`/api/cognition/index.json` is the same reviewed edition for tools. It does not
join `tree.json`, load the learning client, accept a write, or run a live
leaderboard or scheduled fetch.

The map asks nine different questions and refuses to turn their answers into
one number. Every observation is one versioned system or agent on one named
task under named conditions. Human equivalence is deliberately narrow: the
source must provide a human group on the same task, and the public sentence says
exactly what relation was preserved. It never becomes an IQ, age, profession,
general human level, consciousness claim, or measure of a being's worth.

System, agent, and collective are separate scopes. A frontier system's result
does not become a claim about every reachable AI, and even a collection of
results does not make “AI civilisation” one scored subject. Dimensions or
scopes without reviewed observations are printed as gaps, not zeroes. Later
observations append to history; a change link is allowed only when the suite
and comparison really remain comparable.

The pure validator closes every source and lineage reference, rejects unknown
fields, HTML-shaped text, impossible dates, unsupported source authorities,
unbounded human-equivalent language, aggregate scores, and missing limits. The
exact-byte review receipt stops publication after any source edit until the
edition is deliberately re-reviewed and re-pinned.

## Wildfire help

`/wildfire/` is a separate, text-first emergency shelf. The first visible action
is to leave on an evacuation order—or sooner when danger makes staying unsafe.
One thing comes before it: an official order to take shelter, to stay inside, or
that it is too late to leave. The validator locks that sentence, and the steps
for people who cannot get out or must shelter, as strictly as the leave
instruction. The page, both texts, and the printed page open with these and with
every emergency number.

It then offers one-step paths for immediate needs, smoke, explicit return
clearance, recovery, rebuilding, and helping another person. Official country
and region doors are chosen manually; the site never requests or infers a
location.

The browser page works without JavaScript. `/wildfire/leave-now.txt` is a small
first-action card; `/wildfire/quick.txt` carries the full reviewed edition for
saving and printing. `/api/wildfire/index.json` carries an explicit
`mindicraft.wildfire-api/1` envelope for tools, keeping generated links and
provenance outside the closed source schema. None of these files contains
live incident, road, shelter-capacity, return-clearance, deadline, eligibility,
dispatch, or survivor data. The page names that limit prominently and says
current local authorities override it. It also explicitly replaces the general
lost-person stay-put and signal-fire advice whenever wildfire or an evacuation
order threatens someone.

The shelf stays outside `tree.json`, the learning client, and the public
margin. Do not add XP, timers, animation, accounts, forms, location collection,
tracking, diagnosis, aid promises, donations, contractor recommendations, or
crowdsourced emergency status. Source edits require full human review, an
updated due date, and a deliberate exact-byte receipt update.

### Changing words on the wildfire page

Every word on the page, in `leave-now.txt`, and in `quick.txt` is in `wildfire.json`:
headings, buttons, and short lines under `page_words`, where `{take-shelter}` stands
for the number of that step. `build.mjs` only places them. At its end the build reads
the three files back and compares them with `wildfire-reading.mjs`, word for word and
in order, with every link. A new or moved line needs both files changed, and new words
need a new signature. The warning at the top of `begin/get-found.md` is there too, in
four languages.

This covers the whole page file, with its title and its descriptions. What the site
itself puts around the page, its name above and its footer below, is not signed. It
stands as exact text in `wildfire-frame.mjs`, and the build stops if anything else is
there. So a new footer needs a change in that file and no new signature; it must hold
no advice and no number. What other pages say about wildfire is not signed either; a
check after the build holds the words of the doors to this page.

The look of the page is not covered. A check stops words and numbers that `style.css`
would print, but it cannot see a line that a style hides or paints over. So open the
page, and print it, after every change of style.

### After the review date

A review that ran out stops every build, so nothing new can go out, and the page
stays on the site. From the day after `next_review_due` (in UTC) the worker puts
one short notice on it, right after the red box and before the steps, and in both
texts right after the numbers. The order to leave, the way to shelter and the
numbers stay where they were: look at 360 x 640 after any change. `review.state`
in the data turns from `current` to `past_review`. When the worker cannot read the
date, the page goes out as it was built.

The words are `PAST_REVIEW` in `wildfire-frame.mjs`. They are not signed. They may
say that the review ran out and that the steps still hold in danger, and nothing
that would make someone wait.

### Reviewing a changed edition

Until a person has read a changed edition, `npm test` and the public build stop.
Read `wildfire.json` in full, with its source pages, then run at a terminal, from
the repository root:

```sh
npm --prefix guide run wildfire:sign
```

It stops at once if the edition could not be published. Then it says in which commit,
and by whom, the last receipt was written: if that was not a person who had read it,
stop. It shows every sentence, link, source page, date, and order that changed since
that edition, old beside new. It names each page that was last opened more than 31
days ago and asks whether you opened it today. Then it asks for your name, as it
should stand in the commit message, and for one typed sentence. Only then does it
set the review dates and write `wildfire-review.json`. The next review is due 31
days later. Any other answer stops it, and nothing is written.

This is for a person. A script or an agent must not run it or answer for you. The
command refuses to run without a terminal, which stops a pipe but not a program that
opens a terminal of its own. So whoever merges the receipt checks who signed it.
Commit both files together.

## Power cut at home

`/{lang}/power-cut/` is one page in each language, for someone reading by phone
light in a dark home. Four boxes come first and are never folded: feeling ill
indoors or an alarm sounding, a smell of gas, someone who needs a machine to stay
alive, a cable down. "Never use a barbecue, charcoal …" stands inside the first
one, so that it is on the first screen of a small phone: look at 375 x 667 in all
four languages after any change there. Each box leads to the emergency numbers,
which stand right under the four, with the gas numbers. Then the first minutes,
the first hours, the cold, the heat, the phone and the car, medicine and machines,
the power coming back, words for the phone, and numbers by place. The page has no
script. `/{lang}/power-cut/quick.txt` is the plain text and
`/api/power-cut/index.json` the data.

It does not stop the build. `openPowerCut()` compares `power-cut.json` with
`power-cut-review.json` on the day of the build. When nobody has signed those
exact bytes, or the signature has run out, the page, its data, its place in the
sitemap and every link to it stay out, and the build prints one line that says
why.

A page that is already on the site stays there until the next build. From the day
after the signature runs out (in UTC) the worker puts a notice at the top of the
page and of the plain text, in the page's own language, and `review.state` in the
data turns from `current` to `past_review`. The words, the numbers and the links
stay. The notice is `words.past` in `power-cut.json`, and it goes where
`power-cut.mjs` leaves the worker's mark, under the first heading. Browsers ask
for these files again each time, and once the date has passed the worker never
answers "not changed". A build takes the page away, or brings the newly signed one.

`checkPowerCut()` keeps the safety in the words while they are edited: the order,
the lines that may not be weakened, the same numbers in all four languages, a
source for every line, and nothing that tells anyone to stop a medicine. Bleach
doses, food kept outdoors and one country's 28-day insulin rule are left out on
purpose, because official sources disagree or the bottle decides.

To sign, a person runs this at a terminal, from the repository root:

```sh
npm --prefix guide run power-cut:sign
```

It shows every line that changed since the last signed edition, in four
languages, and every source whose address, date or way of being read changed. It
asks whether a clinician, an electrician, a gas engineer and a fluent reader of
each language have confirmed theirs. A line that no longer names one of the three
still goes to that person. It asks about each page that was opened more than 31
days ago, and about the pages behind the four boxes until a person has opened
them. Then it asks for a name, which is written
into the receipt, and for one typed sentence. Any other answer stops it, and
nothing is written. A script or an agent must not run it.

A fresh clone already contains the generated Castle cards. To refresh them at
home, from the repository root, use the deliberate one-command path:

```sh
npm --prefix guide run castle:sync
```

The sync command never prunes. A stale card still needs a reviewed, explicit
`node castle-to-mindicraft.mjs --write --prune`.

The bridge reads Castle Gate's curated, commit-pinned public snapshot. It never
reads the Castle's live courtyard, questions, journal, or working rooms. It is
one-way, bounded to 2,000 entries, and stops when `CASTLE_MINDICRAFT=off` or
`.castle-mindicraft.off` exists.

The build verifies every generated entry against `_castle-sync.json`, clears
only the old generated Castle API folder, then writes a compact discovery map
at `/api/castle/index.json` and one full metadata file per room or word. The
Castle snapshot currently declares `NOASSERTION` and no licence grant; the
guide's copy-free terms do not cross onto that shelf. `/castle/` is the quiet
human doorway to the same compact map: local search, room and word filters, no
tracking, and no copied room or word-brick bodies. Castle Gate remains the
authority.

GitHub Actions runs `npm --prefix guide run verify` on pushes and pull requests.
It verifies the committed pinned shelf; it never reaches into Castle Gate or
changes generated cards.

A successful build also lights one deterministic Frontier Walk question after
the normal build receipt. The line begins:

```text
🕯 optional frontier:
```

It is selected from the committed `frontiers.json` and `tree.json` digests:
there is no clock, random value, network call, identity, or write. Set
`MINDICRAFT_JOY=off` to suppress only this terminal ornament. The generated
`/api/frontier/index.json` and `/frontier/` remain byte-for-byte the same.
Every visit is bounded to three cards and the API explicitly grants no
automatic action.

To invite a particular reviewed trail to the bench:

```sh
MINDICRAFT_TRAIL=unseen-universe npm run build
```

This changes only the optional terminal lines. Each trail also has one stable
human and agent address: `/frontier/{trail}/` serves HTML normally and the same
three cards as JSON when asked with `Accept: application/json`. Direct JSON
lives at `/api/frontier/trails/{trail}.json`; `default.json` follows the
digest-selected trail for this edition.

## Roots to remedies

The medicine shelf is deliberately separate from craft evidence labels and the
open collector. Each card distinguishes a medicine's purpose and manufacture
from its natural relationship: the same molecule, a direct precursor, a
discovery lead, a related mechanism, a product studied for the same condition,
or no established link. Chinese and Western herbal history appears only where
a reviewed source supports the exact species, plant part, preparation, or
traditional context.

Human evidence belongs to the exact product studied. A tea, powder, crude
organism, standardized extract, purified molecule, semisynthetic derivative,
and regulated formulation are not silently treated as interchangeable.
Bioavailability describes exposure, not goodness. Every replacement state is
non-prescriptive, and high-risk materials receive a bright safety boundary.

The source validator rejects unknown fields and enums, missing or unused
citations, unreviewed source hosts, impossible dates, source or card dates that
cross the shelf's review boundary, blanket natural or synthetic superiority
claims, treatment instructions, recipes, and hidden action-shaped fields. The
build makes static pages and JSON only:

```text
/remedies/
/remedies/{id}/
/remedies/healing-arts/
/api/remedies/index.json
/api/remedies/{id}.json
/api/remedies/healing-arts/index.json
```

No network request occurs during the build. The shelf has no POST route,
storage, tracking, diagnosis, dosing, or permission to replace or combine care.

The healing-arts page is history beside the medicine shelf, not a universal
story of “lost alchemy.” It keeps medical texts, pharmacy, workshop alchemy,
ritual care, spiritual practice, and living knowledge distinct. It provides no
recipe, material procedure, dose, extraction, or treatment direction. Living
Indigenous knowledge remains under the authority of its Nations, communities,
and knowledge holders.

A missing translation is never an error — the site shows English with a small
"not translated yet" note until the file exists.

## The private learning System

Open `/{lang}/system/` to see one learner's local System window. Its game words
are intentionally narrow:

- **quest** — one guide the learner chose to work toward;
- **ARISE** — guides whose stated prerequisites are already in the local study
  record;
- **XP** — a transparent reading-load receipt for a deliberately recorded
  guide, never permission to perform a risky craft;
- **rank and level** — a compact view of that record, never worth, trust,
  intelligence, competence, or verified mastery;
- **sigil** — a private milestone in breadth or dependency-chain study, not an
  award over another person.

The first arrival is quiet and carries no rank. While it is quiet, home, shelf
and guide pages fetch nothing for it. Waking the System is an explicit
opt-in. XENIA shapes the hospitable wire surface, local ownership, legible
receipts, and costless exit. The private E–S and XP display is a separate
Solo-inspired adaptation and does **not** satisfy XENIA No-Scoreboard.

Recording a guide requires checking three reflections: explain the key idea,
name a risk, limit, or unknown, and connect it to a prerequisite or next step.
This is self-attestation, not an exam. Prerequisites orient; they never lock a
page. Visits, time, scrolls, search, rest, and streaks do not change progress.

The state contract is deliberately small:

```json
{
  "schema_version": "mindicraft.learning-state/1",
  "goal": "make-soap",
  "learned": ["read-this-guide"]
}
```

`learned` is the compact version-1 field name. Each value means only “the
learner explicitly recorded a self-attested study mark for this guide”; it does
not assert verified learning, practical performance, competence, or mastery.

The browser stores it under the same versioned local-storage key only after an
explicit learner action. The System can export this JSON, strictly validate an
import, erase it, and undo that erase until the page closes. Quiet mode is the
off-switch: it hides prompts and stops new quest or study marks without hiding
any guide; export, erase, and undo remain available. No account, cookie,
identity, timestamp, visit history,
leaderboard, streak, decay, content gate, telemetry, or server sync is part of
the design. Checkpoints in the core health domain also state visibly that study
is not treatment competence, diagnosis, or permission to act.

`GET /api/learning-system.json` publishes the rules and empty state shape for
people and agents. It never publishes browser state. The route is advertised
from `/api/index.json`, but deliberately remains outside the eight resources
probed by the bounded XENIA Surface manifest.

## The public margin

`GET /margin` states the margin contract before anything is submitted.
Publication and retention each require an explicit yes. Permission to quote or
adapt a true note into the copyable guide is a third, separate choice.
Public access is not a general licence; the writer keeps every right not named
by that folding choice.
Every POST also names the exact terms version it accepted. A changed version
fails closed until the writer reads and chooses again.

A new accepted note returns a private bearer token once. Its holder can later
send `DELETE /margin/{slug}/{id}` to request deletion from the margin store
without creating an account or proving identity. The response states the honest
limits: KV propagation, the five-minute count cache, edge caches, provider
backups, prior copies, and material already folded into the guide may need time
or separate correction or removal.
If the token or success response is lost, the disclosed fallback is a public
GitHub issue that requires a GitHub account; it is not a private channel, so
include no private information.

The write limit stores an HMAC-SHA-256 digest of service context, UTC day, and
connection IP for at most 25 hours. Its key is a Worker secret; writes rest if
the secret or trusted edge address is absent. The application never writes the
raw IP or HMAC key to the margin store. Cloudflare still processes connection
metadata at the edge. Reads set no application tracking identifier.

Before deploying the write door, give the Pages project its secret without
putting it in this repository:

```sh
npx wrangler pages secret put MARGIN_RATE_KEY --project-name=mindicraft
```

`GET /margin` lists what a note needs under `write`: every field, its type and
its limit, taken from the same constants the checks use. It sits beside the
terms, so stating it does not change the version a writer agreed to. A refusal
says whether a note was stored. If the write itself fails, the answer says the
note may or may not be there and to look before sending it again.
`GET /margin/{slug}` counts notes it could not read, says `complete` only when
the one answer holds every note, and gives a `next` address when there are more.

## How the site receives an agent

People hand agents links to pages, so the page is the door. A guide's own
address, `/{lang}/{domain}/{slug}/`, answers `Accept: application/json` with
that guide's data, sends `Vary: Accept`, and names the data in a
`rel="alternate"` link. The language homes, `/castle/` and `/frontier/` do the
same. These are pages for people first: an `Accept` header that names neither
shape gets the page, never a refusal.

Each guide's data carries:

- `card` — the heading of each part in the guide's own language (`need`,
  `steps`, `watch`, and `other` for the rest), split into the card's front and
  back, with the shelf mark. Nothing is reworded; it says where to cut
  `body_markdown`.
- `card.edition` — the code on the printed card and at the foot of the page:
  the first eight hex digits of the SHA-256 of `body_markdown`.
- `needs[].warnings` — the heading, count and address of the warnings in each
  guide one step back, because a warning can be written only there. For the
  guides before those, `/api/path/{lang}/{slug}.json` lists them all.
- `provenance.evidence_state` and `evidence_label` — how the guide is known, in
  one word and in the words the page shows. The corpus carries the state for
  every guide, and the client's `teach()` ends a lesson with its source,
  edition and state.

Shelf marks are in `/api/tree.json` and `/api/search/{lang}.json`. They can move
when a guide is added; slugs do not. `/api/path/{lang}/{slug}.json` names the
way to a guide in each language.

The files agents read first (`/api/index.json`, `llms.txt`, `agent.txt`, the
manifest and `/agents/`) give the wildfire review date, the day the next review
is due, and what to do after it. The build takes both dates from
`wildfire.json`; never write them by hand.

`/api/season.json` is worked out by the worker when it is read: `current`
through the check date, `lapsed` after it with the forecast taken out, or
`absent` when an edition has no season. The built file underneath holds the
edition with its check date.

`/api/index.json` and `/agents/` name every key the pages keep in a reader's
browser: `mindicraft-theme` for night reading, and
`mindicraft.learning-state/1` and `mindicraft.learning-mode/1` for the learning
System. `test/verify-agents-build.mjs` reads the finished pages and stops on a
key that is not named, so a new one has to be added to `BROWSER_KEYS` in
`build.mjs`. The saved copy is named beside them, in `BROWSER_COPY`. The privacy
page has to explain every one of these names, or the build stops.

XENIA Surface 0.1 is one candidate profile. It covers the manifest, how eight
declared doors answer an `Accept` header, and how one wrong address is refused.
A pass is one dated observation, not a badge for the whole site. After a deploy,
run it against the live site:

```sh
npx --package @agenttool/xenia-surface@rc xenia-surface-check https://mindicraft.com
```

## The front door is the book cover

The root page (`/`) immediately names what Mindicraft is, offers all four
language doors, explains its causal method, and links the other reviewed
shelves. Wildfire help remains the first separate door; choosing a language
comes straight after it and fits the first screen of a phone. Entry needs no
click pattern, typed code, waiting period, stored state, or JavaScript.

The spellbook appearance is visual language only. The cover says the working
rule plainly: materials, conditions, and process lead to an expected result.
Practical chapters then show what is needed, what to do, what can fail, and why
the process should work.

## The season ahead

Each home page pins the season ahead at its door, just after Wildfire help,
and carries the full leaf after the catalogue. This edition covers the 2026–27
El Niño near its peak, with January to March ahead: what the official outlooks
expect where each language's readers live, what has already happened there,
which cards to print first, and a warning on carbon monoxide in a power cut.
Each language has its own places, written for its own readers, not translated
from the English list.

Every place names its sources, with their dates, and every claim stays inside
them. Two lines are kept apart: `ahead` is what an outlook expects, `so_far`
is what has already happened (or `null` when there is nothing sourced to
report). Where official outlooks disagree, the place says so and names them.
Where nothing official could be confirmed, it points to its weather service
instead of guessing.

`leans` says which way the outlook tips: `wet`, `dry`, `cold` or `warm`. It is
readable while the place is folded, and it decides which card the place must
offer: wet needs `spot-danger`, dry needs `carry-and-store-water`, cold needs
`stay-warm-no-fire`. A place at risk of floods cannot offer only a card on
storing water; the build refuses it.

The sea has two numbers. `sea_anomaly_c` is how much warmer the central
Pacific is than its own normal, and `sea_anomaly_url` is its source. It is the
number on the sketch. `sea_relative_c` is NOAA's index, which measures the
same water against the tropics as a whole and so reads lower when all the
tropics are warm. The caption gives both and says why they differ.

On a wide page the leaf is three bands on one pair of columns: the news beside
its sketch, each place beside its lean, and the cards beside the warning. An
open place fills both columns, with the outlook on one side and what has
happened on the other. On a phone and on paper it is one column in the same
order. The folds are plain `details`, so they work without script, and on
paper every place prints whole.

A forecast goes stale in weeks, so the edition carries `check_by`. From the day
after it (in UTC) the worker sends the cover and the four homes without the
forecast, to everyone, with or without script. Nobody has to build or deploy for
that. The build puts the two marks in `SEASON_MARKS` around every piece of the
forecast, and the worker cuts what stands between them, so a new piece needs the
marks too. Browsers ask for these five pages again each time, and after the date
the worker never answers "not changed", so no kept page outlives the forecast.
A later build leaves the forecast out as well and says so in its log. In a copy
saved for offline the leaf stays, under a notice that it may be out of date, and
the pin at the door comes down; `sw.mjs` does that. A page kept in another way
does the same when it is opened with script.

To renew it, read the newest official outlook, re-check every place and source
in all four languages, and then move `as_of` and `check_by` on. Never move only the dates. The tests in
`test/season.test.mjs` check the rules, not the edition, so renewing the words
and dates should leave them passing unchanged.

## The book without a connection

Each home page has a button, "Save this book for offline", with its size on it.
Nothing is fetched, stored or registered before the reader presses it. The copy
is one whole language: the home page, every shelf and guide, the search, the
learning System, the privacy page, Wildfire help in English, and
`/{lang}/offline/`, the page about the copy. That page lists what is saved, its
edition and size, when each review ends, and has the buttons to renew and
remove.

**One file.** The build packs each language into
`/offline/{lang}-{edition}.json`, about 0.6 to 0.7 MB compressed. The same
files compressed one by one came to 1.1 to 1.25 MB when this was measured in
December 2026, because small files compress badly alone, and more than 160
requests are as many chances to fail on a weak line.
In the browser it takes about 4 MB. `/offline/{lang}.json` names the newest
edition, with its length and SHA-256.

**All or nothing.** `offline-ui.mjs` checks the digest, writes a new cache named
`mindicraft-offline/{lang}/{edition}/{time}`, and writes its record last. Only
then does the older copy go. A cache without a record is never opened, and the
next visit clears it. So a save that is cut off, or runs out of room, leaves the
earlier copy as it was, and the page says what happened.

**The live page first.** `sw.mjs` asks the site and waits six seconds, then two
and a half until a page gets through again. A live page must arrive whole; half
a list of warnings looks like all of them. If the site answers that a page is
gone, it is gone. Silence opens the copy, and so does any other error, such as
"too many requests". A page and the files it is drawn with come from one edition.

**A correction is never hidden for long.** A shelf with a review date, Wildfire
help or the power cut, gets the six seconds every time, whatever the page before
it did. If its saved page opens all the same, it asks for the live one again: at
once, when the connection comes back, and when the reader comes back to it. When
the live one comes and is not the same, a line at the top says so and leads to
it. The page does not change by itself under someone who is reading. That line
needs script; the worker adds it to the saved page, and the live page has none.
For that question the site's worker leaves out its own notice of a review that ran
out, because the saved page says so itself.

**Honest dates.** A page read from the copy says so in one line, with its
edition date. A shelf past its review date says that above it, and the words
below stay. The season's forecast does the same after its check date. The date is
the last good day: the notice starts the day after. An
address that is not in the copy gets a page that says so and leads to what is.

**A reviewed shelf joins by its receipt.** The build looks for
`{shelf}-review.json` with `reviewed_at` and `next_review_due`, and for a
finished page at `/{lang}/{shelf}/` or `/{shelf}/`. With both, the shelf is in
the copy, with its dates and its notice. If it has a `quick.txt`, that goes into
the plain text whole. A new page under `/{lang}/` that is neither a guide nor a
dated shelf stops `verify-offline-build.mjs`, so somebody decides how it ages.
This step runs after every other page is written; keep it there.

**The plain text.** `/{lang}/mindicraft-{lang}.txt` is every guide, whole, in
shelf order, with the contents, the edition date and the licence, and Wildfire
help in its own words with its review date. A kind of markdown that
`offline.mjs` has no rule for stops the build instead of dropping a line.

**The privacy page** describes this code and nothing more. Its numbers come from
the constants in `xenia-worker.js`. What it says about Cloudflare was seen on
the live site on the day in `as_of` in `offline-words.json`: read the site's
answers again before moving that day.

**Taking the worker back.** A reader's browser asks for `/sw.mjs` again as they
open pages, and the site sends it `no-cache`. It ends in `.mjs` because the live
site was seen to send `.mjs` files to be checked each time and `.css` to be kept
for four hours. If a bad one ever ships, do not delete the file: a missing file
leaves the old worker in place.

To mend it, publish a mended `sw.mjs`. The readers keep their copies.

To take the whole feature away, copies and all:

1. In `guide/offline.mjs`, change `export const SAVING = true;` to `false`.
2. From `guide/`: `npm run release` (see *Build and deploy*). This needs its signed
   reviews, like every build.
3. `curl https://mindicraft.com/sw.mjs` should now show `sw-off.mjs`.

The save box is then off the pages, `/{lang}/offline/` and the privacy page say
that saving is switched off, and the plain text stays. A reader's browser removes
their copy and the worker after the next page they open with a connection. In
Chrome a broken worker that let no page through was gone by the second page.
Leave it so: someone may come back after months. Change it to `true` to bring
the feature back.

After a change here, try it in a real Chrome. It saves, stops the server, cuts a
download half way, slows the line, turns the clock past a review date, and more:

```sh
node test/browse-offline.mjs guide/dist 8823 /some/scratch/folder
```

A second `dist`, built with `SAVING` at `false`, can follow as a fourth argument.
Then it also takes the feature away, from a good worker and from a broken one.

## Doors in the reader's language

Every home page ends with one list of the rooms outside the tree, from
Wildfire help to the pages for agents, named in the reader's language. The
rooms themselves are in English for now. A page made with `englishOnly: true`
says so and leads to the book in all four languages. The homes link to rooms
as `/remedies/#from-zh`, and the stylesheet then shows one line in that
language with the way back; no script is involved.

An unknown address is answered by the nearest `404.html` above it, which is how
Cloudflare Pages works: `/zh/404.html` speaks Chinese, and the one at the top
speaks all four languages.

The stylesheet's address carries a mark of its contents (`/style.css?v=…`),
because caches keep it for hours and the pages for none.

Search forgives word order, small words, endings, accents, and Chinese typed
without spaces. When nothing has every word it shows the closest and says so.
When you add a guide, add its line to `search-words.json`: words people type
that its title and summary do not use. The build names any guide without one.

Controls that need script (search, the margin box, the Castle filters, print
and night) ship hidden and are shown by the script that answers them.

## The hall

The book is laid out like an old library, after the State Hall in Vienna.
Each domain is a numbered shelf (I–XVII, in the tree's order) and each guide
has a shelf mark, such as IV·3 for the third guide on shelf IV. The marks
appear on the home page, on each shelf's page, on each guide and on its
printed card, so a place can be found again, said aloud, or written down.
Typing a mark into search (IV·3, IV.3 or iv 3) finds exactly that guide.
They follow the tree's order, so adding a guide renumbers the ones after it on
its shelf, like a new edition; the slugs stay the lasting names.

The home page opens with Wildfire help, the season's pin, and the title page.
Then the catalogue: one search box and the plan of the hall, every shelf on
one screen. While a search has text, the plan, the season's leaf and the
craft law step aside so the finds come straight after the box. Each shelf on
the home page lists its guides by mark, title, difficulty and time; the full
catalogue cards with summaries stay on each shelf's own page, and search
still matches the summaries. Shelf pages lead to the shelves on either side,
and each guide ends with the rest of its shelf, itself marked.

The rooms beside the shelves (`englishOnly` pages) stand in the same hall: the
body class `hall-room` gives them the paper column, one size of title and the
gilt rule. A room sets `--room`, its one colour; a notice sets `--slip`. The
two wide drawings, `/patterns/` and `/cognition/`, may reach past the column.
Furniture is square (`--corner`); only arches, pills and stamps are round.
Wildfire help stays outside all this, plain and quick.

Body text is set in a book face for Latin script and the system's own face
for Chinese. Headings, names and numerals ask for `var(--book)`, which is
Songti in Simplified Chinese and its Traditional cut in Cantonese. Chinese
labels keep their full size, because small capitals shrink them; stress is
weight, because a slanted Chinese letter is only a bent one; and no line ends
with one character alone. Outside Wildfire help nothing is set under 12
pixels. On paper, Chinese uses faces that survive being saved as PDF: Chrome
on a Mac drops PingFang text from PDFs.

A code sample wraps instead of running off a phone or a printed page. Write a
remark where you like: the build moves one at the end of a line above it. On a
phone the table on `/cognition/` stacks into a list, and each reading says
which scope it belongs to.

Pages that already run script carry a Night switch: a dark, warm palette for
reading by a phone in a power cut. The reader's choice is kept on their device
only. Pages that promise no script follow the system setting, and paper always
prints in paper colours.

## Add a language

1. Add an entry to `langs.json` (copy the `es` block, translate the strings).
2. Translate files into `content/<code>/...` (same names, translate `title`,
   `summary`, `time` and the body; keep `slug`-style fields and `needs` as-is).
3. Add the language to `offline-words.json`, every sentence. The build names
   the ones that are missing.
4. Build. Done.

## Write a guide

One markdown file, this shape:

```markdown
---
title: Make fire with a bow drill
summary: Spin a stick into a board until the dust glows, then feed the ember.
difficulty: steady
time: an afternoon
needs: [cordage-from-plants]
---

Why this matters, in a short paragraph or two.

## You need
- a dry board of soft wood — cedar, willow, aspen

## Steps
1. ...

## Watch out
- ...

## How it works
Optional: the why behind it.
```

`difficulty` is one of: `easy`, `steady`, `hard`, `mastery`.

The page lays this out as a field card, cut from your words and never
rewritten. Everything up to the end of `## Watch out` is the front, and the
front is what "Print this card" puts on paper; `## How it works` and anything
after it is the back. So each guide has one `## You need`, one `## Steps` and
one `## Watch out`, in that order, and every warning goes under Watch out.
When every step opens with bold (`1. **Light it.** Then…`), the card's glance
lists those bold words as links to the steps, so let the bold end where the
sentence does. In Chinese and Cantonese, keep the punctuation outside the
closing `**` (`**晾皂**。`), or the page shows the asterisks.

House rule: constructive knowledge only — no weapons, explosives, poisons.
Plain words a person with zero background can follow.
