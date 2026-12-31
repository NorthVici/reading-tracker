import { initLocalDb } from './sqliteEngine.js';

// Every route module calls this before touching the database — cheap after
// the first call, since initLocalDb() caches its own init promise.
export function ensureLocalDb() {
  return initLocalDb();
}

