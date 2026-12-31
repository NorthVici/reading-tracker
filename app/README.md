# Reading Tracker

A reading-tracking app for a phone: shelves, wishlist, purchases, goals and stats. It is a React + Vite site with an on-device SQLite database (sql.js, saved to IndexedDB). There is no server, and the library never leaves the phone.

Live at https://northvici.github.io/reading-tracker/

```
npm ci          # first time
npm run dev     # hot-reload dev server on http://localhost:5173 (its own empty library)
npm run lint    # oxlint
npm run build   # the finished site, in dist/
```

- `src/pages/`: one file per screen. `src/components/`: shared pieces and pop-ups.
- `src/api.js`: what screens call. Each function runs the matching one in `src/localdb/routes/`.
- `src/localdb/`: the database (schema, migrations, sql.js wrapper, one route file per resource).
- `public/sw.js`: the service worker, which picks up new versions.

## Publishing

`.github/workflows/publish.yml` builds and publishes every change to `app/` that reaches `main`. The version in Settings is the build time, set by `vite.config.js`, which also puts it in the service worker's cache name so that phones notice the release. Nothing needs bumping by hand.

## Don't break people's libraries

The phone holds the only copy of the data, in the browser's storage for this web address. These must not change:

- the address of the site;
- the IndexedDB database `reading-tracker-local`, store `sqlite`, key `db`;
- the localStorage names `theme`, `accentColor`, `currency`, `googleBooksKey`, `lastBackupAt`, `coverChecked` and `rtSeriesHidden`.

A new database column needs a guarded migration in `src/localdb/schema.js`, tested on a backup made before the change.
