# Bazaar Flip Tracker → Railway PostgreSQL

This migration replaces the CSV-backed server storage with PostgreSQL.

## What changes

- `server/data/*.csv` becomes local migration input only and is not committed to GitHub.
- `server/csvStore.js` is replaced by `server/dbStore.js`.
- PostgreSQL stores `transactions`, `income`, `categories`, and `settings`.
- CSV download endpoints still work; CSV files are generated from PostgreSQL on demand.
- JSON export remains available as a backup.

## 1. Add PostgreSQL to Railway

In your Railway project:

1. Add a PostgreSQL service.
2. Open the PostgreSQL service and confirm it is running.
3. In the web service's Variables, add a reference to the PostgreSQL service's `DATABASE_URL`.

The application expects:

```text
DATABASE_URL=${{Postgres.DATABASE_URL}}
```

Use the exact PostgreSQL service name Railway gives your database if it is not `Postgres`.

## 2. Install the PostgreSQL client locally

From the project root:

```bash
npm install pg --workspace=server
```

This updates the root lockfile as well.

## 3. Keep your existing CSVs for the migration

Do **not** delete `server/data/` yet. Your current files are the source data for the one-time migration.

The supplied migration script expects:

```text
server/data/categories.csv
server/data/income.csv
server/data/settings.csv
server/data/transactions.csv
```

## 4. Initialize/migrate the database

Set `DATABASE_URL` in your local shell to the Railway PostgreSQL connection string, then run:

```bash
npm run db:migrate --workspace=server
```

The migration is idempotent by record ID, so running it again does not duplicate the existing records.

It should report approximately:

```text
categories: 7
transactions: 3438
income: 49
settings: 1
```

The exact counts should match the CSV files you are migrating.

## 5. Verify the data

Use Railway's PostgreSQL Data tab and confirm the four tables exist:

```text
categories
income
settings
transactions
```

Check row counts before deleting the CSV files.

## 6. Test the application locally

With the same `DATABASE_URL` configured:

```bash
npm run dev
```

Verify:

- transactions load
- income loads
- categories load
- settings load
- adding/editing/deleting transactions works
- adding/editing/deleting income works
- category deletion unassigns its income entries
- CSV exports download correctly
- JSON export works

## 7. Remove CSV data from Git

After the PostgreSQL data has been verified:

```bash
git rm -r --cached server/data
```

Then delete the local directory if you no longer need the migration source:

```bash
# Windows PowerShell
Remove-Item -Recurse -Force server/data
```

The included `server/.gitignore` also ignores `data/` going forward.

Commit the migration:

```bash
git add .
git commit -m "Migrate server storage to PostgreSQL"
git push
```

## 8. Railway deployment

The existing root scripts can continue to build the frontend and start the server.

The server initializes missing PostgreSQL tables automatically on startup, so the normal production command can remain:

```bash
npm start
```

The Railway web service only needs the `DATABASE_URL` environment variable from the PostgreSQL service.

## Important

Do not put the Railway PostgreSQL password or connection string in GitHub. Keep `DATABASE_URL` in Railway Variables and in your local `.env` file only.
