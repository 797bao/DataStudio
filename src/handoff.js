// The MyStats app hands this page its Google sign-in pass the first time it opens it (2026-12-06).
// Why the address at all: the pass lives in the app's own storage, which the page cannot read, and the address is
// what the app gives the page. It goes in the # part, which browsers never send to any server (it used to be in the
// ?query, so GitHub's servers received it). Taken out here, when the code first loads and before anything reads the
// address, and the rest of the # (an anchor like #recaps) is put back.
export const handedGoogleIdToken = (() => {
  const m = window.location.hash.match(/[#&]googleIdToken=([^&]*)/);
  if (!m) return null;
  const rest = window.location.hash.replace(m[0], '').replace(/^&/, '#');
  window.history.replaceState(window.history.state, '',
    window.location.pathname + window.location.search + (rest && rest !== '#' ? rest : ''));
  return decodeURIComponent(m[1]);
})();
