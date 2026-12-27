// The System's door, as it stands on every home, shelf and guide page.
//
// The System starts quiet, and a quiet page should cost a reader nothing. So
// the pages carry only this: one look at the switch the reader sets on the
// System page. While it is off, nothing more is fetched. When it is on, or is
// turned on in another tab, or was on when the back button returns, the
// learning client loads.
//
// build.mjs writes the function into the pages as it stands here. It may use
// only its arguments: the window, and how to load the client.
export function systemDoor(page, load) {
  let open = false;
  const look = () => {
    let awake = false;
    try {
      awake = page.localStorage.getItem('mindicraft.learning-mode/1') === 'play';
    } catch {
      // No storage, no choice: the System stays quiet.
    }
    if (open || !awake) return;
    open = true;
    load().catch(() => {
      open = false;
    });
  };
  page.addEventListener('storage', look);
  page.addEventListener('pageshow', look);
  look();
}
