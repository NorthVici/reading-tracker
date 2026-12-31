import { ensureLocalDb } from '../index.js';

export async function listFormats() {
  const db = await ensureLocalDb();
  return db
    .prepare(
      `SELECT format AS name, COUNT(*) AS book_count
       FROM books
       WHERE format IS NOT NULL
       GROUP BY format
       ORDER BY format`
    )
    .all();
}

// Renames a format on every book that has it. If newName is the name of another
// existing format the two are simply merged; an empty newName clears the format.
// Formats aren't a table of their own — the list is just whatever books carry —
// so this is the only way to fix a typo in bulk.
export async function renameFormat(oldName, newName) {
  const db = await ensureLocalDb();
  const target = (newName ?? '').trim() || null;
  const result = db.prepare('UPDATE books SET format = ? WHERE format = ?').run(target, oldName);
  return { changed: result.changes };
}
