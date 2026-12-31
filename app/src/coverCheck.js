// Does a loaded cover image look like a real book cover? Shared by BookCover
// (so a bad picture shows the app's own placeholder everywhere) and by the cover
// lookups in coverSources.js (so one is never saved, and saved ones get replaced).
//
// Rejected:
//  - Google Books' grey "image not available" picture. Its size is fixed (checked
//    2026-12-08): 300×391 PNG at zoom=2 for a real volume (Dead Drunk, The House
//    of Wolf, A Schooling in Murder, The Sinner's Mark — each with a real zoom=1
//    cover), and 575×750 / 128×170 for a volume id Google doesn't know.
//  - Anything narrower than 80 px or wider than it is tall: "no image" stickers
//    people upload to Open Library (A Taste for Killing's ISBN cover is a 60×40
//    "no image available"). Checked against all 374 covers in the 06/12 backup:
//    only that one is caught. Square images are allowed — audiobook covers are
//    square (The Devils, Conclave, Melmoth…). The narrowest real cover there is 95.
//  - Not applied to the user's own photos (data: URLs), which may be landscape.
//
// A real Google zoom=2 cover of exactly 300×391 would fall back to its own zoom=1
// copy; a real zoom=1 cover of exactly 128×170 would be treated as missing — rare.
const GOOGLE_PLACEHOLDER_SIZES = ['300x391', '575x750', '128x170'];

export function isGooglePlaceholderSize(w, h) {
  return GOOGLE_PLACEHOLDER_SIZES.includes(`${w}x${h}`);
}

export function looksLikeCover(w, h, url = '') {
  if (String(url).startsWith('data:')) return true;
  if (!w || !h) return false;
  if (isGooglePlaceholderSize(w, h)) return false;
  return w >= 80 && h >= w;
}
