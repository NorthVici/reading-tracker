import { useState } from 'react';
import Papa from 'papaparse';
import { Upload } from 'lucide-react';
import { api } from '../api.js';
import { csvRowToBookPayload, CSV_COLUMNS } from '../csv.js';

export default function ImportCsvModal({ onClose, onImported = () => {} }) {
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState(null);
  const [parseError, setParseError] = useState(null);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState(null);

  function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseError(null);
    setResults(null);
    setRows(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        if (result.data.length === 0) {
          setParseError('No rows found in that file.');
          return;
        }
        setRows(result.data);
      },
      error: (err) => setParseError(err.message),
    });
  }

  async function handleImport() {
    if (!rows?.length) return;
    setImporting(true);
    setProgress(0);
    let succeeded = 0;
    const failed = [];
    for (let i = 0; i < rows.length; i++) {
      const { payload, error } = csvRowToBookPayload(rows[i]);
      if (error) {
        failed.push({ row: i + 2, title: rows[i].title || '(no title)', error });
      } else {
        try {
          const book = await api.createBook(payload);
          // A CSV row's current_page is a snapshot, not a session — there's
          // no day-by-day history to import, so this logs it as one entry
          // dated at whichever milestone date is available. Without this,
          // pages-read stats would show nothing for every imported book,
          // since those are derived from reading_log, not current_page.
          // Uses what was SAVED: a To Read/Wishlist row's page is dropped on
          // save (it hasn't been started), so it mustn't be logged either.
          if (book.current_page > 0) {
            await api.backfillLogEntry(book.id, {
              pages_read: book.current_page,
              date: book.finish_date || book.start_date || undefined,
              current_page_after: book.current_page,
            });
          }
          succeeded++;
        } catch (err) {
          failed.push({ row: i + 2, title: payload.title, error: err.message });
        }
      }
      setProgress(i + 1);
    }
    setImporting(false);
    setResults({ succeeded, failed });
    if (succeeded > 0) onImported();
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Import from CSV</h2>
        <p className="empty-hint" style={{ marginTop: 0 }}>
          Only "title" is required. Recognised columns: {CSV_COLUMNS.join(', ')}. Genres and shelves can be
          multiple values separated by commas.
        </p>

        <input type="file" accept=".csv,text/csv" onChange={handleFile} style={{ marginBottom: 10 }} />

        {parseError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem' }}>{parseError}</p>}

        {rows && !results && !importing && (
          <p className="empty-hint">
            Found {rows.length} row{rows.length === 1 ? '' : 's'} in {fileName}. Ready to import.
          </p>
        )}

        {importing && (
          <p className="empty-hint">
            Importing… {progress} / {rows.length}
          </p>
        )}

        {results && (
          <div style={{ marginTop: 10 }}>
            <p>
              {results.succeeded} book{results.succeeded === 1 ? '' : 's'} imported
              {results.failed.length > 0 ? `, ${results.failed.length} failed` : ''}.
            </p>
            {results.failed.length > 0 && (
              <ul className="log-list">
                {results.failed.map((f, i) => (
                  <li key={i}>
                    <span>
                      Row {f.row}: {f.title}
                    </span>
                    <span style={{ color: 'var(--danger)' }}>{f.error}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {results ? 'Close' : 'Cancel'}
          </button>
          {!results && (
            <button type="button" className="btn" onClick={handleImport} disabled={!rows?.length || importing}>
              <Upload size={15} strokeWidth={2} />
              {importing ? 'Importing…' : `Import ${rows?.length || ''} book${rows?.length === 1 ? '' : 's'}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
