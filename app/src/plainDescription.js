// Open Library descriptions are written in markdown, and about 25 of the stored
// ones still carry it — "[The Dark Tower][1]", "[text](url)", "***bold italic***",
// "_italic_" — which showed up as raw symbols on the book page. This reduces
// markdown to plain text. Used when a description is DISPLAYED (so the existing
// stored text is fixed without rewriting anyone's data) and when a new one is
// fetched (lookup.js cleanDescription).
export function plainDescription(text) {
  if (!text) return text;
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // [text](url)
    .replace(/\[([^\]]+)\]\[\d*\]/g, '$1') // [text][1]
    .replace(/^\[\d+\]:.*$/gm, '') // [1]: http://…
    .replace(/(\*{1,3})(?=\S)([^*\n]*?\S)\1/g, '$2') // **bold**, *italic*, ***both***
    .replace(/(\*{1,3})(?=\S)([^*\n]*?\S)\1/g, '$2') // second pass: bold wrapped around italic (**…*x*…**)
    .replace(/\*{2,}/g, '') // any doubled asterisks still left are unpaired markers
    .replace(/(^|[\s(])_{1,2}(?=\S)([^_\n]*?\S)_{1,2}(?=[\s.,;:!?)]|$)/g, '$1$2') // _italic_ at word edges only
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
