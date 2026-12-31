// The database schema (ported from the old server's db.js). This only CREATEs
// tables that don't exist yet — it does NOT migrate. A phone that already holds a
// library keeps whatever columns it was created with, so a new column added here
// won't exist there: any schema change also needs a guarded ALTER TABLE migration
// when the database opens (see CLAUDE.md, "Database / schema changes").
export function createSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT,
      total_pages INTEGER,
      current_page INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'to_read',
      rating INTEGER,
      start_date TEXT,
      finish_date TEXT,
      cover_url TEXT,
      notes TEXT,
      description TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      series_name TEXT,
      series_position REAL,
      format TEXT,
      publication_year INTEGER,
      isbn TEXT,
      times_read INTEGER NOT NULL DEFAULT 0,
      priority INTEGER
    );

    CREATE TABLE IF NOT EXISTS genres (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS book_genres (
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
      PRIMARY KEY (book_id, genre_id)
    );

    CREATE TABLE IF NOT EXISTS shelves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    CREATE TABLE IF NOT EXISTS book_shelves (
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      shelf_id INTEGER NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
      PRIMARY KEY (book_id, shelf_id)
    );

    CREATE TABLE IF NOT EXISTS reading_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      date TEXT NOT NULL DEFAULT (date('now')),
      pages_read INTEGER NOT NULL,
      current_page_after INTEGER
    );

    CREATE TABLE IF NOT EXISTS read_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      start_date TEXT,
      finish_date TEXT,
      rating INTEGER,
      status TEXT
    );

    CREATE TABLE IF NOT EXISTS goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      year INTEGER NOT NULL,
      type TEXT NOT NULL DEFAULT 'total_books',
      genre_name TEXT,
      target INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS purchases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
      date TEXT NOT NULL DEFAULT (date('now')),
      source TEXT,
      price REAL NOT NULL
    );
  `);
}

// Guarded migrations, run every time the database opens (after createSchema on
// a new one). Each adds something only when it's missing, so running it again
// is harmless, and an existing library keeps all its rows.
function hasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
}

// Returns true when it changed anything (so the caller can save straight away).
export function migrateSchema(db) {
  let changed = false;
  // 2026-11-20: read_history.status — 'read' or 'dnf' for that past
  // read-through, so Stats can count finished past reads and leave out ones
  // that were abandoned. Older rows stay NULL and count as finished.
  if (!hasColumn(db, 'read_history', 'status')) {
    db.exec('ALTER TABLE read_history ADD COLUMN status TEXT');
    changed = true;
  }
  return changed;
}
