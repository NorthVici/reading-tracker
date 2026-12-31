import { LocalApiError } from './localdb/errors.js';
import * as localBooks from './localdb/routes/books.js';
import * as localGenres from './localdb/routes/genres.js';
import * as localShelves from './localdb/routes/shelves.js';
import * as localSeries from './localdb/routes/series.js';
import * as localFormats from './localdb/routes/formats.js';
import * as localFixes from './localdb/routes/fixes.js';
import * as localAuthors from './localdb/routes/authors.js';
import * as localLookup from './localdb/routes/lookup.js';
import * as localGoals from './localdb/routes/goals.js';
import * as localPurchases from './localdb/routes/purchases.js';
import * as localReadingLog from './localdb/routes/readingLog.js';
import * as localStats from './localdb/routes/stats.js';
import * as localBackup from './localdb/routes/backup.js';

// The app is phone-only: there is no server, every call runs against the
// on-device sql.js database (localdb/). The functions there throw LocalApiError;
// it is converted to a plain Error here so callers just see an Error with a message.
async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof LocalApiError) throw new Error(err.message);
    throw err;
  }
}

const withoutBlanks = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v));

export const api = {
  getBooks: (params = {}) => run(() => localBooks.listBooks(withoutBlanks(params))),
  getBook: (id) => run(() => localBooks.getBook(id)),
  createBook: (data) => run(() => localBooks.createBook(data)),
  updateBook: (id, data) => run(() => localBooks.updateBook(id, data)),
  deleteBook: (id) => run(() => localBooks.deleteBook(id)),
  logReading: (id, data) => run(() => localBooks.logReading(id, data)),
  backfillLogEntry: (id, data) => run(() => localBooks.backfillLogEntry(id, data)),
  rereadBook: (id) => run(() => localBooks.rereadBook(id)),
  listPastReads: () => run(() => localBooks.listPastReads()),
  reorderBooks: (ids) => run(() => localBooks.reorderBooks({ ids })),
  logPurchase: (id, data) => run(() => localBooks.logPurchase(id, data)),
  deletePurchase: (id) => run(() => localPurchases.deletePurchase(id)),
  deleteLogEntry: (id) => run(() => localReadingLog.deleteLogEntry(id)),
  checkDuplicateBook: ({ isbn, title, author, excludeId }) =>
    run(() => localBooks.checkDuplicateBook(withoutBlanks({ isbn, title, author, excludeId }))),
  uploadCoverPhoto: (id, imageDataUrl) => run(() => localBooks.uploadCoverPhoto(id, { image: imageDataUrl })),

  getGenres: () => run(() => localGenres.listGenres()),
  deleteGenre: (id) => run(() => localGenres.deleteGenre(id)),
  renameGenre: (id, name) => run(() => localGenres.renameGenre(id, name)),

  getShelves: () => run(() => localShelves.listShelves()),
  createShelf: (name) => run(() => localShelves.createShelf(name)),
  deleteShelf: (id) => run(() => localShelves.deleteShelf(id)),

  getSeries: () => run(() => localSeries.listSeries()),

  applyDataFixes: (patch) => run(() => localFixes.applyDataFixes(patch)),
  listAuthors: () => run(() => localAuthors.listAuthors()),
  renameAuthor: (oldName, newName) => run(() => localAuthors.renameAuthor(oldName, newName)),
  getFormats: () => run(() => localFormats.listFormats()),
  renameFormat: (oldName, newName) => run(() => localFormats.renameFormat(oldName, newName)),

  lookupBooks: (q) => run(() => localLookup.lookupBooks(q)),
  lookupByIsbn: (isbn) => run(() => localLookup.lookupByIsbn(isbn)),
  lookupDescription: (key) => run(() => localLookup.lookupDescription(key)),

  getGoals: (year) => run(() => localGoals.listGoals({ year })),
  saveGoal: (data) => run(() => localGoals.saveGoal(data)),
  deleteGoal: (id) => run(() => localGoals.deleteGoal(id)),

  getStats: (year) => run(() => localStats.getStats({ year })),

  getBackup: () => run(() => localBackup.getBackup()),
  restoreBackup: (data) => run(() => localBackup.restoreBackup(data)),
};
