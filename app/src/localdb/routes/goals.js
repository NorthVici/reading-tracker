import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';
import { READS } from './stats.js';

function isLeapYear(y) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function dayOfYear(date) {
  const start = new Date(date.getFullYear(), 0, 1);
  return Math.floor((date - start) / 86400000) + 1;
}

function computeProgress(db, goal) {
  let count;
  if (goal.type === 'genre' && goal.genre_name) {
    count = db
      .prepare(
        `SELECT COUNT(*) AS n
         FROM ${READS} r
         JOIN book_genres bg ON bg.book_id = r.book_id
         JOIN genres g ON g.id = bg.genre_id
         WHERE strftime('%Y', r.finish_date) = ? AND g.name = ?`
      )
      .get(String(goal.year), goal.genre_name).n;
  } else {
    count = db
      .prepare(`SELECT COUNT(*) AS n FROM ${READS} r WHERE strftime('%Y', r.finish_date) = ?`)
      .get(String(goal.year)).n;
  }

  const result = { ...goal, count, percent: Math.min(100, Math.round((count / goal.target) * 100)) };

  const now = new Date();
  if (goal.year === now.getFullYear()) {
    const daysInYear = isLeapYear(goal.year) ? 366 : 365;
    const expected = (goal.target * dayOfYear(now)) / daysInYear;
    result.pace = Math.round(count - expected);
  }

  return result;
}

export async function listGoals(query = {}) {
  const db = await ensureLocalDb();
  const year = query.year ? Number(query.year) : new Date().getFullYear();
  const goals = db.prepare('SELECT * FROM goals WHERE year = ? ORDER BY type, genre_name').all(year);
  return goals.map((g) => computeProgress(db, g));
}

export async function saveGoal(body = {}) {
  const db = await ensureLocalDb();
  const { year, type = 'total_books', genre_name = null, target } = body;

  if (!year || !target || Number(target) <= 0) {
    throw new LocalApiError(400, 'year and a positive target are required');
  }
  if (type === 'genre' && !genre_name) {
    throw new LocalApiError(400, 'genre_name is required for genre goals');
  }

  const existing =
    type === 'genre'
      ? db.prepare('SELECT id FROM goals WHERE year = ? AND type = ? AND genre_name = ?').get(year, type, genre_name)
      : db.prepare("SELECT id FROM goals WHERE year = ? AND type = 'total_books'").get(year);

  let goalId;
  if (existing) {
    db.prepare('UPDATE goals SET target = ? WHERE id = ?').run(Number(target), existing.id);
    goalId = existing.id;
  } else {
    const result = db
      .prepare('INSERT INTO goals (year, type, genre_name, target) VALUES (?, ?, ?, ?)')
      .run(year, type, type === 'genre' ? genre_name : null, Number(target));
    goalId = result.lastInsertRowid;
  }

  const goal = db.prepare('SELECT * FROM goals WHERE id = ?').get(goalId);
  return computeProgress(db, goal);
}

export async function deleteGoal(id) {
  const db = await ensureLocalDb();
  const result = db.prepare('DELETE FROM goals WHERE id = ?').run(id);
  if (result.changes === 0) throw new LocalApiError(404, 'Goal not found');
  return null;
}
