/**
 * Data integrity tests for the migration runner (#205).
 *
 * Runs the real `runMigrations` against a file-backed database. Deliberately
 * avoids `applyMigration` / `applyAllMigrations`: they swallow
 * "duplicate column name", which is the failure being tested.
 */
import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import {
  MIGRATION_FILES,
  MIGRATIONS_DIR,
  readMigration,
  entryTypeId,
  anyLabelId,
  columnsOf,
} from '../../lib/db/test-helpers';
import { runMigrations } from '../../lib/db/migrate';
import { createAdapter } from './adapter';

const migrations = MIGRATION_FILES.map(readMigration);
const LATEST = migrations.length;
const VERSIONS = migrations.map((_, i) => i + 1);
const TS = '2026-11-20T08:00:00-08:00';

const USER_TABLES = ['entry', 'entry_label', 'routine', 'routine_entry_type'];

type Row = Record<string, unknown>;
type UserRows = Record<string, { columns: string[]; rows: Row[] }>;

let dir: string;
/** What a freshly migrated database looks like. Built once, compared in every case. */
let freshSchema: unknown[];
let freshCounts: Record<string, number>;

beforeAll(async () => {
  const fresh = await buildAt(':memory:', LATEST);
  freshSchema = schemaOf(fresh);
  freshCounts = rowCounts(fresh);
  fresh.close();
});

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'haven-migrate-'));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

/** Opens a database the way the app does: foreign keys are not enabled. */
function open(file: string): Database.Database {
  const db = new Database(file);
  db.pragma('foreign_keys = OFF');
  return db;
}

/** Opens a database at `version`, built by the runner itself. */
async function buildAt(file: string, version: number): Promise<Database.Database> {
  const db = open(file);
  await runMigrations(createAdapter(db), migrations.slice(0, version));
  return db;
}

/** Inserts whatever user data a database at `version` can hold. */
function insertUserRows(db: Database.Database, version: number): void {
  if (version < 2) return;
  const entryId = db
    .prepare(`INSERT INTO entry (entry_type_id, timestamp, created_at, notes) VALUES (?, ?, ?, ?)`)
    .run(entryTypeId(db, 'Food'), TS, TS, 'slow start').lastInsertRowid;

  if (version < 3) return;
  db.prepare(`INSERT INTO entry_label (entry_id, label_id) VALUES (?, ?)`).run(
    entryId,
    anyLabelId(db, 'Food'),
  );

  if (version < 9) return;
  const routineId = db
    .prepare(`INSERT INTO routine (name, created_at, updated_at) VALUES ('Morning', ?, ?)`)
    .run(TS, TS).lastInsertRowid;
  db.prepare(
    `INSERT INTO routine_entry_type (routine_id, name, entry_type_id, created_at, updated_at)
     VALUES (?, 'Oats', ?, ?, ?)`,
  ).run(routineId, entryTypeId(db, 'Food'), TS, TS);
}

function tableNames(db: Database.Database): string[] {
  const rows = db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`).all();
  return (rows as { name: string }[]).map((r) => r.name);
}

function selectRows(db: Database.Database, table: string, columns: string[]): Row[] {
  return db.prepare(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY rowid`).all() as Row[];
}

/** Captures the user rows, with the columns that exist right now. */
function snapshotUserRows(db: Database.Database): UserRows {
  const present = tableNames(db);
  const out: UserRows = {};
  for (const table of USER_TABLES.filter((t) => present.includes(t))) {
    const columns = columnsOf(db, table);
    out[table] = { columns, rows: selectRows(db, table, columns) };
  }
  return out;
}

function expectUserRowsUnchanged(db: Database.Database, before: UserRows): void {
  for (const [table, { columns, rows }] of Object.entries(before)) {
    expect(selectRows(db, table, columns)).toEqual(rows);
  }
}

function schemaOf(db: Database.Database): unknown[] {
  return db.prepare(`SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name`).all();
}

function rowCounts(db: Database.Database): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const table of tableNames(db)) {
    counts[table] = (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  }
  return counts;
}

function userVersion(db: Database.Database): unknown {
  return db.pragma('user_version', { simple: true });
}

/**
 * Asserts a recovered or upgraded database is intact and indistinguishable from
 * a freshly migrated one, apart from the user rows it held beforehand.
 */
function expectFullyMigrated(db: Database.Database, before: UserRows): void {
  expect(userVersion(db)).toBe(LATEST);
  expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  expect(db.pragma('foreign_key_check')).toEqual([]);
  expectUserRowsUnchanged(db, before);

  const expectedCounts = { ...freshCounts };
  for (const [table, { rows }] of Object.entries(before)) {
    expectedCounts[table] += rows.length;
  }
  expect(schemaOf(db)).toEqual(freshSchema);
  expect(rowCounts(db)).toEqual(expectedCounts);
}

describe('runMigrations: killed around the version write', () => {
  const cases = VERSIONS.flatMap((v) => [
    [v, 'before'],
    [v, 'after'],
  ]) as [number, 'before' | 'after'][];

  it.each(cases)('reopens cleanly after dying at version %i, %s the write', async (v, point) => {
    const file = path.join(dir, 'haven.db');
    const snap = path.join(dir, 'snap.db');
    const db = await buildAt(file, v - 1);
    insertUserRows(db, v - 1);
    const before = snapshotUserRows(db);

    // A thrown error alone is not a crash, because the runner's transaction
    // would catch it and roll back. Keep what is on disk at that instant.
    const crash = () => {
      copyFileSync(file, snap);
      if (existsSync(`${file}-journal`)) copyFileSync(`${file}-journal`, `${snap}-journal`);
      throw new Error('crash');
    };
    const real = createAdapter(db);
    const crashing = {
      ...real,
      async execAsync(sql: string) {
        const isVersionWrite = sql === `PRAGMA user_version = ${v}`;
        if (isVersionWrite && point === 'before') crash();
        await real.execAsync(sql);
        if (isVersionWrite) crash();
      },
    };
    await expect(runMigrations(crashing, migrations)).rejects.toThrow('crash');
    db.close();

    const reopened = open(snap);
    await runMigrations(createAdapter(reopened), migrations);
    expectFullyMigrated(reopened, before);
    reopened.close();
  });
});

describe('runMigrations: upgrading', () => {
  it.each([0, ...VERSIONS])('upgrades from version %i without changing user data', async (n) => {
    const db = await buildAt(path.join(dir, 'haven.db'), n);
    insertUserRows(db, n);
    const before = snapshotUserRows(db);

    await runMigrations(createAdapter(db), migrations);

    expectFullyMigrated(db, before);
    db.close();
  });

  it('leaves no trace of a migration that fails partway', async () => {
    const db = await buildAt(path.join(dir, 'haven.db'), LATEST);
    insertUserRows(db, LATEST);
    const before = snapshotUserRows(db);
    const broken = 'CREATE TABLE t (x); INSERT INTO missing VALUES (1);';

    await expect(runMigrations(createAdapter(db), [...migrations, broken])).rejects.toThrow(
      'missing',
    );

    expect(userVersion(db)).toBe(LATEST);
    expect(tableNames(db)).not.toContain('t');
    expectUserRowsUnchanged(db, before);

    await runMigrations(createAdapter(db), migrations);
    expectFullyMigrated(db, before);
    db.close();
  });
});

describe('migration file contract', () => {
  it('lists every .sql file in version order', () => {
    const onDisk = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    expect(MIGRATION_FILES).toEqual(onDisk);
  });

  // A stray COMMIT would silently end the runner's transaction early.
  it.each(MIGRATION_FILES)('%s leaves transactions and the version to the runner', (file) => {
    const raw = readMigration(file);
    const sql = raw.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--.*$/gm, '');
    const forbidden = /^\s*(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE|VACUUM)\b/i;

    expect(sql.split(';').filter((statement) => forbidden.test(statement))).toEqual([]);
    expect(sql).not.toMatch(/\bOR\s+ROLLBACK\b/i);
    expect(sql).not.toMatch(/\bON\s+CONFLICT\s+ROLLBACK\b/i);
    expect(sql).not.toMatch(/\bRAISE\s*\(\s*ROLLBACK\b/i);
    expect(raw).not.toMatch(/user_version/i);
  });
});
