import { useRef, useState } from 'react';
import Papa from 'papaparse';
import { Upload, Download, Check, DatabaseBackup, DatabaseZap, RefreshCw, Tags, Tag, ImageDown, FileCheck, UserPen, BookOpen } from 'lucide-react';
import { api } from '../api.js';
import { bookToCsvRow, CSV_COLUMNS } from '../csv.js';
import { ACCENT_OPTIONS, getAccent, setAccent, THEME_OPTIONS, getTheme, setTheme } from '../theme.js';
import { CURRENCY_OPTIONS, getCurrency, setCurrency } from '../currency.js';
import ImportCsvModal from '../components/ImportCsvModal.jsx';
import ConfirmModal from '../components/ConfirmModal.jsx';
import ShelfRow from '../components/ShelfRow.jsx';
import ManageFormatsModal from '../components/ManageFormatsModal.jsx';
import ManageGenresModal from '../components/ManageGenresModal.jsx';
import ManageAuthorsModal from '../components/ManageAuthorsModal.jsx';
import FindCoversModal from '../components/FindCoversModal.jsx';
import FindPagesModal from '../components/FindPagesModal.jsx';
import ApplyFixesModal from '../components/ApplyFixesModal.jsx';
import PageHeader from '../components/PageHeader.jsx';
import GoogleBooksKeySetting from '../components/GoogleBooksKeySetting.jsx';
import { daysSinceBackup, markBackedUp } from '../backupStatus.js';

export default function Settings() {
  const [accent, setAccentState] = useState(getAccent());
  const [theme, setThemeState] = useState(getTheme());
  const [currency, setCurrencyState] = useState(getCurrency());
  const [showImport, setShowImport] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null);
  const [backingUp, setBackingUp] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [pendingRestore, setPendingRestore] = useState(null);
  const [backupError, setBackupError] = useState(null);
  const restoreInputRef = useRef(null);
  const [updating, setUpdating] = useState(false);
  const [showFormats, setShowFormats] = useState(false);
  const [showGenres, setShowGenres] = useState(false);
  const [showCovers, setShowCovers] = useState(false);
  const [showPages, setShowPages] = useState(false);
  const [showFixes, setShowFixes] = useState(false);
  const [showAuthors, setShowAuthors] = useState(false);
  const [updateMsg, setUpdateMsg] = useState(null);
  const [sinceBackup, setSinceBackup] = useState(daysSinceBackup());

  function handlePickAccent(key) {
    setAccent(key);
    setAccentState(key);
  }

  function handlePickTheme(key) {
    setTheme(key);
    setThemeState(key);
  }

  function handlePickCurrency(key) {
    setCurrency(key);
    setCurrencyState(key);
  }

  async function handleExport() {
    setExporting(true);
    setError(null);
    try {
      const all = await api.getBooks({});
      const csv = Papa.unparse({ fields: CSV_COLUMNS, data: all.map(bookToCsvRow) });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reading-tracker-export-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  }

  async function handleBackupDownload() {
    setBackingUp(true);
    setBackupError(null);
    try {
      const backup = await api.getBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `reading-tracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      markBackedUp();
      setSinceBackup(0);
    } catch (err) {
      setBackupError(err.message);
    } finally {
      setBackingUp(false);
    }
  }

  async function handleRestoreFileChosen(e) {
    const file = e.target.files[0];
    if (!file) return;
    setBackupError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed.tables || typeof parsed.tables !== 'object') {
        throw new Error('This file doesn’t look like a Reading Tracker backup.');
      }
      setPendingRestore(parsed);
    } catch (err) {
      setBackupError(err.message);
      e.target.value = '';
    }
  }

  async function handleConfirmRestore() {
    setRestoring(true);
    setBackupError(null);
    try {
      await api.restoreBackup(pendingRestore);
      markBackedUp(); // the data now matches a file that exists elsewhere
      window.location.reload();
    } catch (err) {
      setBackupError(err.message);
      setRestoring(false);
      setPendingRestore(null);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  }

  // Forces the newest version: throws away the app-shell cache and the service
  // worker (NOT the library — that's IndexedDB, untouched) and reloads. Only does
  // anything once the network has been confirmed reachable, so it can't leave the
  // app unable to start offline.
  async function handleCheckForUpdate() {
    setUpdating(true);
    setUpdateMsg(null);
    try {
      const probe = await fetch(`${import.meta.env.BASE_URL}index.html`, { cache: 'no-store' });
      if (!probe.ok) throw new Error('offline');
      const regs = (await navigator.serviceWorker?.getRegistrations()) || [];
      await Promise.all(regs.map((r) => r.unregister()));
      for (const key of await caches.keys()) await caches.delete(key);
      window.location.reload();
    } catch {
      setUpdateMsg('Couldn\'t reach the internet — try again when you\'re online.');
      setUpdating(false);
    }
  }

  function handleCancelRestore() {
    setPendingRestore(null);
    if (restoreInputRef.current) restoreInputRef.current.value = '';
  }

  return (
    <div>
      <PageHeader title="Settings" subtitle="Personalise the app and manage your data." />

      <div className="section-title">Appearance</div>
      <div role="radiogroup" aria-label="Appearance" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {THEME_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={theme === opt.key}
            className={theme === opt.key ? 'btn' : 'btn btn-secondary'}
            onClick={() => handlePickTheme(opt.key)}
          >
            {opt.label}
          </button>
        ))}
      </div>

      <div className="section-title">Pick Your Accent Colour</div>
      <div className="accent-swatch-grid">
        {ACCENT_OPTIONS.map((opt) => (
          <button
            key={opt.key}
            type="button"
            className="accent-swatch-btn"
            onClick={() => handlePickAccent(opt.key)}
            title={opt.label}
          >
            <span className="accent-swatch" style={{ background: opt.swatch }}>
              {accent === opt.key && <Check size={16} strokeWidth={3} color="#fff" />}
            </span>
            <span className="accent-swatch-label">{opt.label}</span>
          </button>
        ))}
      </div>

      <div className="section-title">Currency</div>
      <p className="empty-hint" style={{ marginTop: 0 }}>
        Used for purchase prices and spend stats throughout the app. This only changes the symbol shown — amounts
        aren't converted.
      </p>
      <select
        className="select"
        value={currency}
        onChange={(e) => handlePickCurrency(e.target.value)}
        style={{ marginBottom: 8 }}
      >
        {CURRENCY_OPTIONS.map((opt) => (
          <option key={opt.key} value={opt.key}>
            {opt.label}
          </option>
        ))}
      </select>

      <div className='section-title'>Your data</div>
      {error && <div className='error-box'>{error}</div>}
      <div className='shelf-list'>
        <ShelfRow
          label='Import CSV'
          subtitle='Add books from a spreadsheet'
          icon={Upload}
          onClick={() => setShowImport(true)}
        />
        <ShelfRow
          label='Export CSV'
          subtitle={exporting ? 'Exporting…' : 'Download your books as a .csv'}
          icon={Download}
          onClick={handleExport}
          disabled={exporting}
        />
      </div>
      <p className='empty-hint' style={{ marginTop: 10 }}>
        For import to populate everything, your .csv should have a header row with these column names
        (case-insensitive, any order, all except title optional):
        <br />
        {CSV_COLUMNS.join(', ')}
      </p>

      {showImport && <ImportCsvModal onClose={() => setShowImport(false)} />}

      <div className='section-title'>Full backup</div>
      {backupError && <div className='error-box'>{backupError}</div>}
      <p className='empty-hint' style={{ marginTop: 0 }}>
        CSV only covers book details — it can't capture your reading history, purchases, or goals. A full backup
        saves everything as a single .json file, and restoring replaces all of your current data with what's in it.
      </p>
      <p className="empty-hint backup-status" style={{ marginTop: 0 }}>
        {sinceBackup === null
          ? 'Never backed up. Your library only exists on this phone — download a backup and keep the file somewhere safe (cloud drive, email to yourself).'
          : sinceBackup === 0
            ? 'Last backup: today.'
            : `Last backup: ${sinceBackup} ${sinceBackup === 1 ? 'day' : 'days'} ago.`}
      </p>
      <div className='shelf-list'>
        <ShelfRow
          label='Download full backup'
          subtitle={backingUp ? 'Backing up…' : 'Everything, as one .json file'}
          icon={DatabaseBackup}
          onClick={handleBackupDownload}
          disabled={backingUp}
        />
        <ShelfRow
          label='Restore from backup'
          subtitle={restoring ? 'Restoring…' : 'Replace all data from a backup file'}
          icon={DatabaseZap}
          onClick={() => restoreInputRef.current?.click()}
          disabled={restoring}
        />
        <input
          ref={restoreInputRef}
          type='file'
          accept='application/json'
          style={{ display: 'none' }}
          onChange={handleRestoreFileChosen}
        />
      </div>

      <div className='section-title'>Tidy up</div>
      <div className='shelf-list'>
        <ShelfRow
          label='Manage genres'
          subtitle='Rename, merge or delete a genre (fixes typos)'
          icon={Tag}
          onClick={() => setShowGenres(true)}
        />
        <ShelfRow
          label='Manage authors'
          subtitle='Fix an author spelled two ways, or merge them'
          icon={UserPen}
          onClick={() => setShowAuthors(true)}
        />
        <ShelfRow
          label='Manage formats'
          subtitle='Rename, merge or clear a format (fixes typos)'
          icon={Tags}
          onClick={() => setShowFormats(true)}
        />
        <ShelfRow
          label='Find missing covers'
          subtitle='Look up covers for books that have none'
          icon={ImageDown}
          onClick={() => setShowCovers(true)}
        />
        <ShelfRow
          label='Find missing page counts'
          subtitle='Look up page counts so your pages-read stats add up'
          icon={BookOpen}
          onClick={() => setShowPages(true)}
        />
        <ShelfRow
          label='Apply data fixes'
          subtitle='Merge corrected years and descriptions from a file'
          icon={FileCheck}
          onClick={() => setShowFixes(true)}
        />
      </div>
      {showGenres && <ManageGenresModal onClose={() => setShowGenres(false)} />}
      {showAuthors && <ManageAuthorsModal onClose={() => setShowAuthors(false)} />}
      {showFormats && <ManageFormatsModal onClose={() => setShowFormats(false)} />}
      {showCovers && <FindCoversModal onClose={() => setShowCovers(false)} />}
      {showPages && <FindPagesModal onClose={() => setShowPages(false)} />}
      {showFixes && <ApplyFixesModal onClose={() => setShowFixes(false)} />}

      <GoogleBooksKeySetting />

      <div className='section-title'>About</div>
      <div className='shelf-list'>
        <ShelfRow
          label='Check for updates'
          subtitle={updating ? 'Updating…' : 'Reloads the app with the newest version. Your library is not touched.'}
          icon={RefreshCw}
          onClick={handleCheckForUpdate}
          disabled={updating}
        />
      </div>
      {updateMsg && <p className='empty-hint' style={{ marginTop: 8 }}>{updateMsg}</p>}
      <p className='empty-hint' style={{ marginTop: 10 }}>
        Version {import.meta.env.VITE_BUILD_ID || 'dev'}
      </p>

      {pendingRestore && (
        <ConfirmModal
          title="Restore from backup?"
          message="This replaces every book, shelf, purchase, reading log entry, and goal with what's in this backup file. Anything added or changed since the backup was taken will be lost. This can't be undone."
          confirmLabel="Restore"
          onConfirm={handleConfirmRestore}
          onCancel={handleCancelRestore}
        />
      )}
    </div>
  );
}
