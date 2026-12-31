// Stats' explanation of read books that don't fully count, and where to fix them.
export default function MissingDataNotes({ undated, withoutPages }) {
  if (!undated && !withoutPages) return null;
  return (
    <div className="empty-hint uncounted-note data-notes">
      {undated > 0 && (
        <p>
          {undated === 1
            ? '1 read book has no finish date. It counts in your all-time totals but not in any year. Find it under Shelves → Read, in the Date unknown group.'
            : `${undated} read books have no finish date. They count in your all-time totals but not in any year. Find them under Shelves → Read, in the Date unknown group.`}
        </p>
      )}
      {withoutPages > 0 && (
        <p>
          {withoutPages === 1
            ? "1 read book has no page count, so its pages aren't counted."
            : `${withoutPages} read books have no page count, so their pages aren't counted.`}{' '}
          Settings → Find missing page counts can fill them in.
        </p>
      )}
    </div>
  );
}
