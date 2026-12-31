import { ensureLocalDb } from '../index.js';

export async function listSeries() {
  const db = await ensureLocalDb();
  return db
    .prepare(
      `SELECT series_name AS name, COUNT(*) AS book_count
       FROM books
       WHERE series_name IS NOT NULL
       GROUP BY series_name
       ORDER BY series_name`
    )
    .all();
}
