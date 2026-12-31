import { useEffect, useState } from 'react';
import { api } from '../api.js';
import BookCover from './BookCover.jsx';

const EMPTY_CHANGES = { addGenres: '', removeGenres: '', format: '', year: '', addShelves: '' };

const splitNames = (text) => text.split(',').map((name) => name.trim()).filter(Boolean);
const bookCount = (n) => `${n} ${n === 1 ? 'book' : 'books'}`;

// `names` plus each of `extra` that isn't already there, ignoring case.
function withNames(names, extra) {
  const result = [...names];
  for (const name of extra) {
    if (!result.some((n) => n.toLowerCase() === name.toLowerCase())) result.push(name);
  }
  return result;
}

function BulkField({ id, label, value, onChange, placeholder, hint, options, inputMode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        list={options ? `${id}-options` : undefined}
        inputMode={inputMode}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {options && (
        <datalist id={`${id}-options`}>
          {options.map((o) => (
            <option key={o.name} value={o.name} />
          ))}
        </datalist>
      )}
      {hint && <p className="bulk-hint">{hint}</p>}
    </div>
  );
}

// Two steps: tick books, then fill in what to change on all of them. Only the
// filled-in fields are sent, so everything else on each book is left alone —
// dates, status and ratings deliberately can't be changed here.
export default function BulkEditModal({ books, onClose, onDone }) {
  const [step, setStep] = useState('pick'); // pick | edit
  const [selected, setSelected] = useState(() => new Set());
  const [changes, setChanges] = useState(EMPTY_CHANGES);
  const [options, setOptions] = useState({ genres: [], formats: [], shelves: [] });
  const [progress, setProgress] = useState(null); // { done, total } while saving
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([api.getGenres(), api.getFormats(), api.getShelves()])
      .then(([genres, formats, shelves]) => setOptions({ genres, formats, shelves }))
      .catch(() => {}); // only the typing suggestions are lost
  }, []);

  const allSelected = books.length > 0 && selected.size === books.length;
  const addGenres = splitNames(changes.addGenres);
  const removeGenres = splitNames(changes.removeGenres).map((g) => g.toLowerCase());
  const addShelves = splitNames(changes.addShelves);
  const format = changes.format.trim();
  const year = changes.year.trim();
  const hasChanges = Boolean(addGenres.length || removeGenres.length || addShelves.length || format || year);

  const setChange = (field) => (value) => setChanges((c) => ({ ...c, [field]: value }));

  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function patchFor(book) {
    const patch = {};
    if (addGenres.length || removeGenres.length) {
      const kept = (book.genres || []).map((g) => g.name).filter((name) => !removeGenres.includes(name.toLowerCase()));
      patch.genres = withNames(kept, addGenres);
    }
    if (addShelves.length) {
      patch.shelves = withNames((book.shelves || []).map((s) => s.name), addShelves);
    }
    if (format) patch.format = format;
    if (year) patch.publication_year = Number(year);
    return patch;
  }

  async function save() {
    if (year && !/^\d{1,4}$/.test(year)) {
      setError('The year should be a number, like 1949');
      return;
    }
    setError(null);
    const chosen = books.filter((b) => selected.has(b.id));
    let done = 0;
    setProgress({ done, total: chosen.length });
    try {
      for (const book of chosen) {
        await api.updateBook(book.id, patchFor(book));
        done += 1;
        setProgress({ done, total: chosen.length });
      }
      onDone(chosen.length);
    } catch (err) {
      setError(`${err.message} (${done} of ${chosen.length} updated)`);
      setProgress(null);
    }
  }

  return (
    <div className="modal-overlay" onClick={progress ? undefined : onClose}>
      <div className="modal modal-tall" onClick={(e) => e.stopPropagation()}>
        <h2>{step === 'pick' ? 'Select books' : `Edit ${bookCount(selected.size)}`}</h2>

        {step === 'pick' ? (
          <>
            <div className="bulk-toolbar">
              <span>
                {selected.size} of {books.length} selected
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setSelected(allSelected ? new Set() : new Set(books.map((b) => b.id)))}
              >
                {allSelected ? 'Select none' : 'Select all'}
              </button>
            </div>
            <div className="modal-scroll bulk-list">
              {books.map((book) => (
                <label key={book.id} className={`bulk-row${selected.has(book.id) ? ' is-selected' : ''}`}>
                  <input
                    type="checkbox"
                    className="bulk-check"
                    checked={selected.has(book.id)}
                    onChange={() => toggle(book.id)}
                  />
                  <BookCover src={book.cover_url} title={book.title} author={book.author} size="sm" className="bulk-cover" lazy />
                  <span className="bulk-text">
                    <span className="bulk-title">{book.title}</span>
                    {book.author && <span className="bulk-author">{book.author}</span>}
                  </span>
                </label>
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={onClose}>
                Cancel
              </button>
              <button type="button" className="btn" disabled={selected.size === 0} onClick={() => setStep('edit')}>
                {selected.size ? `Next: edit ${selected.size}` : 'Select books'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="modal-scroll">
              <p className="bulk-intro">
                Fill in only what you want to change. Empty fields are left as they are. Reading dates, status and ratings
                aren't touched.
              </p>
              <BulkField
                id="bulk_add_genres"
                label="Add genres"
                value={changes.addGenres}
                onChange={setChange('addGenres')}
                placeholder="Classics, Drama"
                hint="Added alongside each book's existing genres."
                options={options.genres}
              />
              <BulkField
                id="bulk_remove_genres"
                label="Remove genres"
                value={changes.removeGenres}
                onChange={setChange('removeGenres')}
                placeholder="Fiction"
                options={options.genres}
              />
              <BulkField
                id="bulk_format"
                label="Format"
                value={changes.format}
                onChange={setChange('format')}
                placeholder="Physical, Ebook, Audiobook"
                options={options.formats}
              />
              <BulkField
                id="bulk_year"
                label="First published"
                value={changes.year}
                onChange={setChange('year')}
                placeholder="1949"
                hint="Sets the same year on every selected book."
                inputMode="numeric"
              />
              <BulkField
                id="bulk_add_shelves"
                label="Add to custom shelves"
                value={changes.addShelves}
                onChange={setChange('addShelves')}
                placeholder="Owned, Favourites"
                options={options.shelves}
              />
              {error && <div className="error-box">{error}</div>}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={Boolean(progress)}
                onClick={() => {
                  setError(null);
                  setStep('pick');
                }}
              >
                Back
              </button>
              <button type="button" className="btn" disabled={!hasChanges || Boolean(progress)} onClick={save}>
                {progress ? `Updating ${progress.done} of ${progress.total}…` : `Update ${bookCount(selected.size)}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
