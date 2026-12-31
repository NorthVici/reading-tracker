// Shared by CoverPlaceholder and the month wrap-up image, so a book with no
// cover gets the same colour everywhere.

export const PALETTE = [
  [14, 38, 42], // terracotta
  [32, 42, 44], // ochre
  [92, 24, 38], // sage
  [158, 26, 34], // pine
  [190, 32, 38], // teal
  [212, 34, 42], // slate blue
  [248, 22, 46], // dusk violet
  [330, 24, 44], // dusty rose
  [352, 36, 42], // brick
];

export function hash(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

export function initial(title) {
  const t = (title || '').replace(/^(the|a|an)\s+/i, '').trim();
  return (t[0] || '?').toUpperCase();
}
