import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

// Authors aren't a table: a book's `author` is one text field, with several authors
// joined by "; " (see CLAUDE.md). So the author list is built by splitting every
// book's field, and a rename rewrites that one name inside each book that has it.
// A spelling difference ("H.P. Lovecraft" / "H. P. Lovecraft", "Michael McDowell" /
// "Michael Mcdowell") otherwise counts as two authors in Top authors.
const splitAuthors = (author) =>
  (author || '')
    .split(';')
    .map((a) => a.trim())
    .filter(Boolean);
const squash = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export async function listAuthors() {
  const db = await ensureLocalDb();
  const counts = new Map();
  for (const { author } of db.prepare('SELECT author FROM books').all()) {
    for (const name of splitAuthors(author)) counts.set(name, (counts.get(name) || 0) + 1);
  }
  const names = [...counts.keys()];
  return names
    .map((name) => ({
      name,
      book_count: counts.get(name),
      // other spellings that differ only in case, spacing or punctuation
      similar: names.filter((other) => other !== name && squash(name) === squash(other)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

// Renames `oldName` to `newName` on every book that has that exact author. If a book
// already lists the new name too, the two collapse into one entry. Renaming to a name
// that exists elsewhere is therefore a merge.
export async function renameAuthor(oldName, newName) {
  const db = await ensureLocalDb();
  const target = (newName ?? '').trim();
  if (!target) throw new LocalApiError(400, 'Author name is required');
  if (target.includes(';')) throw new LocalApiError(400, 'Use one author name here (no semicolons)');

  const update = db.prepare('UPDATE books SET author = ? WHERE id = ?');
  let changed = 0;
  db.exec('BEGIN');
  try {
    for (const book of db.prepare('SELECT id, author FROM books').all()) {
      const names = splitAuthors(book.author);
      if (!names.includes(oldName)) continue;
      const seen = new Set();
      const next = [];
      for (const n of names) {
        const name = n === oldName ? target : n;
        if (seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        next.push(name);
      }
      update.run(next.join('; '), book.id);
      changed++;
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw new LocalApiError(400, `Couldn't rename the author: ${err.message}`);
  }
  if (changed === 0) throw new LocalApiError(404, 'Author not found');
  return { changed };
}
