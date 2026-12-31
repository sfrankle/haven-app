import * as SQLite from 'expo-sqlite';
import { migrations } from './migrations/index';
import { runMigrations } from './migrate';

let _db: SQLite.SQLiteDatabase | null = null;
let _initPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Returns the singleton database instance, opening and migrating it on first call.
 * Concurrent callers during app startup share the same initialization promise,
 * preventing multiple open handles.
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return Promise.resolve(_db);
  if (_initPromise) return _initPromise;
  _initPromise = SQLite.openDatabaseAsync('haven.db')
    .then(async (db) => {
      await runMigrations(db, migrations);
      _db = db;
      return db;
    })
    .catch((err) => {
      _initPromise = null; // allow retry on next call
      throw err;
    });
  return _initPromise;
}
