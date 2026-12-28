# The offline book: a roadmap

Mindicraft is written for the hours when ordinary help is slow. For most
readers the likeliest of those hours is a power cut at home: the phone still
has some charge from a power bank or a small solar panel, but the wifi is
down and the mobile network may be failing too. A survival book that only
opens online fails at exactly that moment.

Each stage below makes the book more useful with no connection. None of them
changes what the book says without the review the book already asks for.

## Before any stage ships

The public build has been stopped since 2026-09-04, the day after the wildfire
review was due (`guide/wildfire-review.json`). A person has to re-review the
wildfire shelf and re-pin it. Moving the date to get a build through would
make the receipt say something untrue, so that is not an option.

## Stage 0: field cards (in review)

Every guide opens onto a card: what to have ready, the steps, and the
warnings, whole and in the author's order, with the why on the back. "Print
this card" prints the front on one sheet for most guides. Each card carries
an edition code taken from its own words, on screen and on paper, so a
printed card can be checked against the page later.

Paper is the first offline copy. Before the power goes, print the cards you
would want in the drawer.

## Stage 1: save the book for offline (built, waiting for a build that can ship)

Everything below is built, and described in `README.md` under "The book
without a connection". It was tried in Chrome on a Mac, with the server stopped
and with the clock turned forward.

What is left:

- Try it on a real iPhone, a real Android phone, and in Safari and Firefox. No
  one has. On an iPhone, look at what is left after a week without a visit, and
  whether a copy saved in Safari opens from the home screen.
- After the first deploy, check that `/sw.mjs` comes as JavaScript with
  `cache-control: no-cache`, and `/offline/en.json` with `no-cache` too.
- A reader of each language should read the new words, the privacy page first.
- The privacy page has no private address to write to, only public GitHub
  issues. A person has to choose one.
- The other rooms (remedies, Frontier, Castle and the rest) are not in the copy.

What it set out to do:

- **An explicit choice.** "Save this book for offline" is a tap the reader
  makes, never a silent download. One language of the book is about
  0.6–0.7 MB compressed as one file (about 4 MB in the browser); the API
  files are not needed for reading and stay online.
- **The whole book, not single pages.** Warnings live on the pages a guide
  links to as well as on the guide: boiling water over coals points to
  "Cook food over fire", and that is where the carbon monoxide warning is.
  A saved page whose links go dead offline loses them.
- **A copy that keeps its own styles.** A page opened without its stylesheet
  turns white at night and loses the warning panel. The saved copy carries
  what it needs to look the same offline.
- **A page that says what this copy is.** It lists the edition, the
  languages saved, and when each reviewed shelf's review runs out.
- **Dates that stay honest offline.** Past a shelf's review date, the saved
  copy shows a banner saying to check official sources when you can. The
  content stays visible.
- **A plain-text download** of the whole book, for any device and any
  printer.
- **A privacy page**, at `/privacy/` and in each language. It says plainly: no
  accounts, no tracking.

## Stage 2: when the power goes out at home

The page is written, in all four languages, with its sources
(`guide/power-cut.json`). It is not on the site: it waits for a clinician, an
electrician, a gas engineer, fluent readers, and a person to sign it
(`npm --prefix guide run power-cut:sign`). What follows is the plan it came from.

Today the book has no page about power cuts. This would be a new shelf, with
the same discipline as the wildfire shelf: named sources, a review receipt
with an expiry, and all four languages with bilingual review. Topics a
reviewer would need to check:

- carbon monoxide from generators, barbecues, heaters and camping stoves
  used indoors
- food in a fridge or freezer without power, and when to throw it out
- water when pumps stop
- staying warm, or staying cool
- light without fire risk
- keeping phones and power banks charged, and making the charge last
- medical devices that need power
- who to tell, and how to get help when lines are down

Some craft guides already help here, such as staying warm without fire,
boiling and storing water, and first aid. Others, like an open fire, are
wrong indoors. Linking them from this shelf is a reviewed choice, not a
keyword match. The craft guides were written for the outdoors, too: at
home, a reader skips past gourds and hot stones to reach the steps they can
use, so the shelf's own guides put the home steps first.

## Stage 3: an iOS app

The offline book as an app, built through
[orchard](https://github.com/cambridgetcg/orchard) and published under
Mindicraft's own name: the field cards, search, and saved editions with their
review dates. Known App Review risks are guideline 4.2 (an app has to do
more than a repackaged website) and 1.4.1 (apps with medical information
get closer scrutiny). It also needs the privacy page and a support page.

## Stage 4: Android

Orchard's Android decision is still open, and so is the question of which
account publishes it.

## Throughout

- No accounts, no tracking, no gate.
- Every offline copy shows its edition and review dates.
- An English page standing in for a missing translation says so.
- Safety text is never shortened, folded away, or summarised in new words
  without review.
