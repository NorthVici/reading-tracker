// Wraps sql.js (SQLite compiled to WebAssembly) behind an API shaped like
// node:sqlite's DatabaseSync — prepare().run()/.get()/.all(), plus a plain
// exec() for DDL/transactions — so the ported route files below can reuse
// the exact same SQL the real server runs, not a hand-rewritten JS version
// of the same logic. The whole database lives in memory as a byte array and
// is re-serialized to IndexedDB a short debounce after each write; see
// schedulePersist() below for why that's "a moment after", not instant.
import initSqlJs from 'sql.js';
import { createSchema, migrateSchema } from './schema.js';

const IDB_NAME = 'reading-tracker-local';
const IDB_STORE = 'sqlite';
const IDB_KEY = 'db';
const PERSIST_DEBOUNCE_MS = 150;

let dbInstance = null;
let writeQueue = Promise.resolve();
let persistTimer = null;

function openIdb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadBytesFromIdb() {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function saveBytesToIdb(bytes) {
  const idb = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = idb.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function persistNow() {
  writeQueue = writeQueue.then(() => {
    const bytes = dbInstance.export();
    // sql.js's export() closes and re-opens the database, which silently resets
    // per-connection settings — foreign_keys went back to OFF after the first save
    // of every session, so ON DELETE CASCADE stopped working (a deleted book's
    // purchase stayed in the spend total). Turn it back on every time.
    dbInstance.run('PRAGMA foreign_keys = ON');
    return saveBytesToIdb(bytes);
  });
  return writeQueue;
}

// Debounced so a route handler that fires several .run() calls in a row
// (e.g. creating a book, then attaching genres, then shelves) serializes
// the whole ~multi-MB database once, not once per statement. The tradeoff:
// a crash/reload within this window can lose the very latest write — an
// acceptable risk for a personal single-user app, not worth a heavier
// durability mechanism for.
function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistNow();
  }, PERSIST_DEBOUNCE_MS);
}

// node:sqlite (and better-sqlite3, which it mirrors) lets you bind named
// parameters from a plain object with bare keys — `db.prepare('...@title...').run({title: 'x'})`
// — but sql.js's bind() requires the object's keys to carry the same sigil
// as the placeholder itself (`{'@title': 'x'}`). backup.js's restore is the
// one caller that uses this style (inserting whole rows via `@column`
// placeholders), so bindArgs() bridges the two conventions: a single plain
// object argument gets its keys re-prefixed with `@` before being handed to
// sql.js, everything else binds positionally as before.
function bindArgs(stmt, args) {
  if (args.length === 1 && args[0] !== null && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    const named = {};
    for (const [key, value] of Object.entries(args[0])) {
      named[`@${key}`] = value;
    }
    stmt.bind(named);
  } else {
    stmt.bind(args);
  }
}

class Statement {
  constructor(raw, sql) {
    this.raw = raw;
    this.sql = sql;
  }

  run(...args) {
    const stmt = this.raw.prepare(this.sql);
    try {
      bindArgs(stmt, args);
      stmt.step();
    } finally {
      stmt.free();
    }
    const idResult = this.raw.exec('SELECT last_insert_rowid() AS id');
    const lastInsertRowid = idResult.length ? idResult[0].values[0][0] : undefined;
    const changes = this.raw.getRowsModified();
    schedulePersist();
    return { lastInsertRowid, changes };
  }

  get(...args) {
    const stmt = this.raw.prepare(this.sql);
    try {
      bindArgs(stmt, args);
      return stmt.step() ? stmt.getAsObject() : undefined;
    } finally {
      stmt.free();
    }
  }

  all(...args) {
    const stmt = this.raw.prepare(this.sql);
    const rows = [];
    try {
      bindArgs(stmt, args);
      while (stmt.step()) {
        rows.push(stmt.getAsObject());
      }
    } finally {
      stmt.free();
    }
    return rows;
  }
}

export const localDb = {
  exec(sql) {
    this.raw.run(sql);
    schedulePersist();
  },
  prepare(sql) {
    return new Statement(this.raw, sql);
  },
  // Bypasses the debounce — used right after a full restore so the newly
  // imported data is durably saved immediately rather than trusting the
  // usual short delay.
  flush() {
    if (persistTimer) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    return persistNow();
  },
};

// The schema declares ON DELETE CASCADE, but SQLite only enforces foreign keys
// when asked to — and node:sqlite (which the original server used) asks by default
// while sql.js does not. Without this, deleting a book left its purchases,
// reading log, read history and genre/shelf links behind, inflating the spend
// totals and the genre/shelf counts. Found in the 2026-10-16 bug check.
// removeOrphans() also clears any such rows already sitting in a database (or a
// restored backup) from before the fix.
const ORPHAN_CLEANUP = [
  'DELETE FROM reading_log WHERE book_id NOT IN (SELECT id FROM books)',
  'DELETE FROM purchases WHERE book_id NOT IN (SELECT id FROM books)',
  'DELETE FROM read_history WHERE book_id NOT IN (SELECT id FROM books)',
  'DELETE FROM book_genres WHERE book_id NOT IN (SELECT id FROM books) OR genre_id NOT IN (SELECT id FROM genres)',
  'DELETE FROM book_shelves WHERE book_id NOT IN (SELECT id FROM books) OR shelf_id NOT IN (SELECT id FROM shelves)',
];

export function removeOrphans() {
  let removed = 0;
  for (const sql of ORPHAN_CLEANUP) {
    localDb.raw.run(sql);
    removed += localDb.raw.getRowsModified();
  }
  if (removed > 0) schedulePersist();
  return removed;
}

let initPromise = null;

export function initLocalDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const SQL = await initSqlJs({ locateFile: (file) => `${import.meta.env.BASE_URL}${file}` });
    const existingBytes = await loadBytesFromIdb();
    dbInstance = existingBytes ? new SQL.Database(existingBytes) : new SQL.Database();
    localDb.raw = dbInstance;
    if (!existingBytes) {
      createSchema(localDb);
      await localDb.flush();
    }
    if (migrateSchema(localDb)) await localDb.flush();
    dbInstance.run('PRAGMA foreign_keys = ON');
    if (removeOrphans() > 0) await localDb.flush();
    return localDb;
  })();
  return initPromise;
}
