import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';

export async function listGenres() {
  const db = await ensureLocalDb();
  return db
    .prepare(
      `SELECT g.id, g.name, COUNT(bg.book_id) AS book_count
       FROM genres g
       LEFT JOIN book_genres bg ON bg.genre_id = g.id
       GROUP BY g.id
       ORDER BY g.name`
    )
    .all();
}

export async function deleteGenre(id) {
  const db = await ensureLocalDb();
  const result = db.prepare('DELETE FROM genres WHERE id = ?').run(id);
  if (result.changes === 0) throw new LocalApiError(404, 'Genre not found');
  return null;
}

// Moves every genre goal from one genre name to another. Goals are unique per
// (year, genre) — saving a second one just updates the first — so if the target name
// already has a goal for that year the two are folded into one, keeping the higher
// target, rather than leaving two goals counting the same books.
function repointGoals(db, fromName, toName) {
  for (const goal of db.prepare('SELECT * FROM goals WHERE genre_name = ?').all(fromName)) {
    const dupe = db
      .prepare("SELECT * FROM goals WHERE year = ? AND type = 'genre' AND genre_name = ? AND id != ?")
      .get(goal.year, toName, goal.id);
    if (dupe) {
      db.prepare('UPDATE goals SET target = ? WHERE id = ?').run(Math.max(dupe.target, goal.target), dupe.id);
      db.prepare('DELETE FROM goals WHERE id = ?').run(goal.id);
    } else {
      db.prepare('UPDATE goals SET genre_name = ? WHERE id = ?').run(toName, goal.id);
    }
  }
}

// Renames a genre. If another genre already has the new name (compared without
// regard to case, so "fantasy" folds into "Fantasy") the two are MERGED: every
// book on the old genre is moved to the existing one — a book that had both just
// keeps one link — and the old genre is deleted. Genre goals refer to a genre by
// name (goals.genre_name, not an id), so they are re-pointed too; otherwise a
// "Fantasy" reading challenge would silently stop counting after a rename.
export async function renameGenre(id, newName) {
  const db = await ensureLocalDb();
  const name = (newName ?? '').trim();
  if (!name) throw new LocalApiError(400, 'Genre name is required');
  const genre = db.prepare('SELECT * FROM genres WHERE id = ?').get(id);
  if (!genre) throw new LocalApiError(404, 'Genre not found');
  const existing = db.prepare('SELECT * FROM genres WHERE name = ? COLLATE NOCASE AND id != ?').get(name, id);

  db.exec('BEGIN');
  try {
    if (existing) {
      db.prepare(
        'INSERT OR IGNORE INTO book_genres (book_id, genre_id) SELECT book_id, ? FROM book_genres WHERE genre_id = ?'
      ).run(existing.id, id);
      db.prepare('DELETE FROM book_genres WHERE genre_id = ?').run(id);
      db.prepare('DELETE FROM genres WHERE id = ?').run(id);
      repointGoals(db, genre.name, existing.name);
    } else {
      db.prepare('UPDATE genres SET name = ? WHERE id = ?').run(name, id);
      repointGoals(db, genre.name, name);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw new LocalApiError(400, `Couldn't rename the genre: ${err.message}`);
  }
  return { merged: Boolean(existing) };
}
