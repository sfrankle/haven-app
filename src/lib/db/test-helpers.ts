/**
 * Shared helpers for better-sqlite3 database tests.
 * Centralises the migrations directory path, DB setup, and migration runner
 * so schema-integrity and seed-integrity tests stay DRY.
 */
import Database from 'better-sqlite3';
import { readFileSync } from 'fs';
import path from 'path';

export const MIGRATIONS_DIR = path.join(__dirname, '../../lib/db/migrations');

/**
 * The ordered list of migration files — mirrors lib/db/migrations/index.ts.
 *
 * We can't import the production manifest directly because it uses require()
 * on .sql files via the Metro sql-loader transformer, which is not available
 * in Jest/Node. So we maintain this explicit list here.
 *
 * IMPORTANT: when you add a migration to lib/db/migrations/index.ts, add the
 * filename here too — in the same position.
 */
export const MIGRATION_FILES = [
  'v1__schema.sql',
  'v2__seed-base.sql',
  'v3__seed-food.sql',
  'v4__seed-fodmap.sql',
  'v5__seed-emotions.sql',
  'v6__seed-activity.sql',
  'v7__seed-physical.sql',
  'v8__focus-tables.sql',
  'v9__routine-tables.sql',
  'v10__routine-item-amount.sql',
];

export function readMigration(filename: string): string {
  return readFileSync(path.join(MIGRATIONS_DIR, filename), 'utf8');
}

/**
 * Applies the pending migrations in order, as `runMigrations` (migrate.ts) does.
 * Pass `through` (a filename from MIGRATION_FILES) to stop after that
 * migration, e.g. to build a database as an older release left it before
 * testing the next migration's effect on existing data.
 */
export function applyAllMigrations(
  db: Database.Database,
  options?: { through?: string },
): void {
  let files = MIGRATION_FILES;
  if (options?.through !== undefined) {
    files = MIGRATION_FILES.slice(0, versionOf(options.through));
  }
  for (const file of files) {
    applyMigration(db, file);
  }
}

/**
 * Applies a single migration file with the runner's semantics: the file and its
 * `user_version` write share one transaction, and an applied version is skipped.
 * Throws rather than jumping over a pending migration.
 *
 * A synchronous twin of `runMigrations`, so tests can build a database without
 * awaiting. To run a file's SQL again, use `db.exec(readMigration(file))`.
 */
export function applyMigration(db: Database.Database, filename: string): void {
  const version = versionOf(filename);
  const applied = db.pragma('user_version', { simple: true }) as number;
  if (version <= applied) return;
  if (version > applied + 1) {
    throw new Error(`Cannot apply '${filename}' to a database at version ${applied}`);
  }
  db.transaction(() => {
    db.exec(readMigration(filename));
    db.pragma(`user_version = ${version}`);
  })();
}

/** The `user_version` a database has once `filename` is applied. */
function versionOf(filename: string): number {
  const index = MIGRATION_FILES.indexOf(filename);
  if (index === -1) throw new Error(`Unknown migration '${filename}'`);
  return index + 1;
}

/**
 * Opens an in-memory DB with FK enforcement on and returns it.
 *
 * The handle is raw: errors it throws are better-sqlite3 `SqliteError`s, which
 * are not realm-local `Error`s and so fail `rejects.toThrow()` with a
 * misleading "did not throw" (see #179 and the header of
 * `src/__tests__/db/adapter.ts`). Sync `expect(fn).toThrow()` is unaffected.
 * Route any *async* throw assertion through `createAdapter`, which normalises.
 */
export function openTestDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  return db;
}

/** Returns the entry_type id for a given name (guaranteed by seed). */
export function entryTypeId(raw: Database.Database, name: string): number {
  const row = raw.prepare('SELECT id FROM entry_type WHERE name = ?').get(name) as
    | { id: number }
    | undefined;
  if (!row) throw new Error(`entry_type '${name}' not found in seed`);
  return row.id;
}

/** Returns any enabled label id for a given entry_type name. */
export function anyLabelId(raw: Database.Database, entryTypeName: string): number {
  const row = raw
    .prepare(
      `SELECT l.id FROM label l
       JOIN entry_type et ON l.entry_type_id = et.id
       WHERE et.name = ? AND l.is_enabled = 1
       LIMIT 1`
    )
    .get(entryTypeName) as { id: number } | undefined;
  if (!row) throw new Error(`No enabled label for entry_type '${entryTypeName}'`);
  return row.id;
}

/** Column names of a table, in schema order. */
export function columnsOf(raw: Database.Database, table: string): string[] {
  return (raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
}
