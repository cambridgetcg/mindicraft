// What the site itself puts around the wildfire page: its name and way back above, its
// footer below.
//
// None of this is advice, so it is not in the signed file. A new footer must not ask
// a person to sign the same emergency words again. It is held here as exact text: the
// build stops if anything else stands around the page. Put no advice and no phone
// number here. Whoever reviews the code reads it.

export const ABOVE = `<a class="skip" href="#main">Skip to the text</a>
<header class="top">
  <a class="brand" href="/en/">Mindicraft</a>
  <div class="top-actions"></div>
</header>
<main id="main">
<p class="greeting" id="from-zh" lang="zh">这一页目前只有英文。 <a href="/zh/">回到中文版</a></p>
<p class="greeting" id="from-yue" lang="yue">呢頁暫時得英文。 <a href="/yue/">返去廣東話版</a></p>
<p class="greeting" id="from-es" lang="es">Esta página está solo en inglés por ahora. <a href="/es/">Volver al libro en español</a></p>`;

export const BELOW = `</main>
<footer class="foot">Made to be copied. Take it, print it, translate it, pass it on.<span class="foot-doors"><a href="/en/offline/">Saved copy</a> · <a href="/en/privacy/">Privacy</a></span></footer>`;

// One line that is not signed comes to stand on the page itself, and in its two
// texts, but only from the day after the review date: nobody can sign the words
// that say a signature ran out. xenia-worker.js puts it after the red box and
// before the steps. It may not weaken them: in danger they still hold.
export const PAST_REVIEW =
  'The review of this page ran out on {date}. In danger, still act on local orders and on the steps below. For the rest, go by the official sites it links to.';
