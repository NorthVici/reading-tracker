import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

export async function listShelves() {
  const db = await ensureLocalDb();
  return db
    .prepare(
      `SELECT s.id, s.name, COUNT(bs.book_id) AS book_count
       FROM shelves s
       LEFT JOIN book_shelves bs ON bs.shelf_id = s.id
       GROUP BY s.id
       ORDER BY s.name`
    )
    .all();
}

export async function createShelf(name) {
  const db = await ensureLocalDb();
  if (!name || !name.trim()) throw new LocalApiError(400, 'Name is required');
  try {
    const result = db.prepare('INSERT INTO shelves (name) VALUES (?)').run(name.trim());
    return { id: result.lastInsertRowid, name: name.trim(), book_count: 0 };
  } catch {
    throw new LocalApiError(409, 'Shelf already exists');
  }
}

export async function deleteShelf(id) {
  const db = await ensureLocalDb();
  const result = db.prepare('DELETE FROM shelves WHERE id = ?').run(id);
  if (result.changes === 0) throw new LocalApiError(404, 'Shelf not found');
  return null;
}
