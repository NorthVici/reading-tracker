// Client-side port of server/routes/backup.js — same table list, same
// delete-then-reinsert transaction. This is how a phone's local database
// gets seeded from a PC export, and how you'd pull a phone's local data back
// off it — see the manual-sync note in CLAUDE.md.
import { ensureLocalDb } from '../index.js';
import { LocalApiError } from '../errors.js';
import { removeOrphans } from '../sqliteEngine.js';

const TABLES = ['genres', 'shelves', 'books', 'book_genres', 'book_shelves', 'reading_log', 'read_history', 'goals', 'purchases'];

export async function getBackup() {
  const db = await ensureLocalDb();
  const tables = {};
  for (const name of TABLES) {
    tables[name] = db.prepare(`SELECT * FROM ${name}`).all();
  }
  return { version: 1, exportedAt: new Date().toISOString(), tables };
}

export async function restoreBackup(body = {}) {
  const db = await ensureLocalDb();
  const { tables } = body || {};
  if (!tables || typeof tables !== 'object') {
    throw new LocalApiError(400, 'Missing tables in backup file');
  }
  for (const name of TABLES) {
    if (!Array.isArray(tables[name])) {
      throw new LocalApiError(400, `Backup file is missing or has an invalid "${name}" table`);
    }
  }

  // Foreign keys are off for the swap (a backup file can contain orphan rows from
  // before they were enforced, which would otherwise abort the whole restore) and
  // any orphans are cleared once it has committed.
  db.raw.run('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    for (const name of [...TABLES].reverse()) {
      db.exec(`DELETE FROM ${name}`);
    }
    for (const name of TABLES) {
      const rows = tables[name];
      if (rows.length === 0) continue;
      const columns = Object.keys(rows[0]);
      const placeholders = columns.map((c) => `@${c}`).join(', ');
      const stmt = db.prepare(`INSERT INTO ${name} (${columns.join(', ')}) VALUES (${placeholders})`);
      for (const row of rows) {
        stmt.run(row);
      }
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw new LocalApiError(400, `Restore failed: ${err.message}`);
  } finally {
    db.raw.run('PRAGMA foreign_keys = ON');
  }
  removeOrphans();

  await db.flush();
  return { ok: true, tables: Object.fromEntries(TABLES.map((name) => [name, tables[name].length])) };
}
