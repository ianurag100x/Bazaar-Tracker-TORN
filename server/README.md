# Bazaar Flip Tracker Server

Express API backed by PostgreSQL.

## Environment

Set `DATABASE_URL` to a PostgreSQL connection string.

## Local database setup

Initialize the schema:

```bash
npm run db:init --workspace=server
```

To migrate the existing CSV files in `server/data/` into PostgreSQL:

```bash
npm run db:migrate --workspace=server
```

Run the server:

```bash
npm run dev --workspace=server
```

After the migration has been verified, `server/data/` and the old CSV store can be removed.
