/**
 * The synchronous migration helpers must keep the runner's semantics: each file
 * applied once, in one transaction with its version write.
 */
import {
  MIGRATION_FILES,
  openTestDb,
  applyAllMigrations,
  applyMigration,
  columnsOf,
} from '../../lib/db/test-helpers';

const V8 = 'v8__focus-tables.sql';
const V9 = 'v9__routine-tables.sql';
const V10 = 'v10__routine-item-amount.sql';

describe('migration test helpers', () => {
  let db: ReturnType<typeof openTestDb>;

  const userVersion = () => db.pragma('user_version', { simple: true });

  beforeEach(() => {
    db = openTestDb();
  });

  afterEach(() => {
    db.close();
  });

  it('skips versions that are already applied', () => {
    applyAllMigrations(db);

    expect(() => applyMigration(db, V10)).not.toThrow();
    expect(() => applyAllMigrations(db)).not.toThrow();
    expect(userVersion()).toBe(MIGRATION_FILES.length);
  });

  it('refuses to jump over a pending migration', () => {
    applyAllMigrations(db, { through: V8 });

    expect(() => applyMigration(db, V10)).toThrow('database at version 8');
    expect(userVersion()).toBe(8);
  });

  it('leaves no trace of a migration that fails partway', () => {
    applyAllMigrations(db, { through: V8 });
    // v9 creates its tables and entry.routine_id before adding this column.
    db.exec('ALTER TABLE entry ADD COLUMN routine_completion_id INTEGER');

    expect(() => applyMigration(db, V9)).toThrow('duplicate column name: routine_completion_id');

    expect(userVersion()).toBe(8);
    expect(columnsOf(db, 'routine')).toEqual([]);
    expect(columnsOf(db, 'entry')).not.toContain('routine_id');
  });
});
