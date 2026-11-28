# Connect HQ to ARCNIR (read-only)

"Import from ARCNIR" copies your open ARCNIR tasks into HQ's Work space. HQ only **reads**
ARCNIR's database, with a login that can't change anything. About 5 minutes, done once.

## 1. Make a read-only login on Neon

1. Open the Neon console → the ARCNIR project → **SQL Editor** (database `neondb`).
2. Make up a long password (e.g. from your password manager), then run this, with your
   password in place of `CHANGE-ME`:

```sql
CREATE ROLE hq_reader WITH LOGIN PASSWORD 'CHANGE-ME';
ALTER ROLE hq_reader SET default_transaction_read_only = on;
GRANT CONNECT ON DATABASE neondb TO hq_reader;
GRANT USAGE ON SCHEMA public TO hq_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO hq_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO hq_reader;
```

Make the role with SQL like this, not the console's "Add role" button: console roles get
admin rights (`neon_superuser`), this one only gets to read.

3. Neon → **Connect** → copy the connection string for `neondb`, then swap the user and
   password for `hq_reader` and yours. It looks like:

```
postgresql://hq_reader:YOUR-PASSWORD@ep-xxxx-xxxx.us-east-2.aws.neon.tech/neondb?sslmode=require
```

## 2. Give it to HQ (on Kali)

```bash
cd ~/hq
nano .env            # add the line below at the end, save (Ctrl+O, Enter, Ctrl+X)
ARCNIR_DATABASE_URL=postgresql://hq_reader:...@...neon.tech/neondb?sslmode=require
docker compose up -d web
```

## 3. Import

HQ → **Settings → ARCNIR**: check "I am, on ARCNIR" shows you, then **Import from ARCNIR**.
After that it re-imports every hour by itself (switch off in the same place), and the
**Plan** page has the button too.

## What it does

- Brings open tasks assigned to you; their subtasks become steps. Space: Work, area: IT Firm.
- Re-imports update title, priority and due date when they changed on ARCNIR.
- Finished or archived on ARCNIR → closed in HQ (no XP; you didn't do it in HQ).
- Finishing a task in HQ does **not** change ARCNIR.

## Undo

Remove the `ARCNIR_DATABASE_URL` line, `docker compose up -d web`, and in Neon:
`DROP OWNED BY hq_reader; DROP ROLE hq_reader;`
