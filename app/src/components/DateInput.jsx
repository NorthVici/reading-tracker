// A date field with its own Clear button: the iPhone date picker can't empty a
// date (its Reset only goes back to the original value), so without this a
// wrongly set date could never be removed.
export default function DateInput({ id, value, onChange }) {
  return (
    <div className="date-clear-row">
      <input id={id} type="date" className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="btn btn-secondary btn-sm date-clear-btn" onClick={() => onChange('')}>
          Clear
        </button>
      )}
    </div>
  );
}
