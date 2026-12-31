/** The part of expo-sqlite's SQLiteDatabase the migration runner uses. */
export interface MigrationDb {
  getFirstAsync<T>(sql: string): Promise<T | null>;
  execAsync(sql: string): Promise<void>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

/**
 * Runs pending migrations. Index 0 = version 1, index 1 = version 2, etc.
 *
 * Each migration and its `user_version` write share one transaction
 * (`user_version` is transactional), so a migration is applied exactly once.
 *
 * Rules for migration files:
 * - no `BEGIN`, `COMMIT`, `ROLLBACK` or `VACUUM`
 * - seed inserts stay `INSERT OR IGNORE`, so they never overwrite user rows
 * - `PRAGMA foreign_keys` is a no-op inside a transaction, so a table rebuild
 *   cannot toggle it from its SQL file
 *
 * Assumes a single runner per connection.
 */
export async function runMigrations(db: MigrationDb, migrations: string[]): Promise<void> {
  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let i = result?.user_version ?? 0; i < migrations.length; i++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(migrations[i]);
      await db.execAsync(`PRAGMA user_version = ${i + 1}`);
    });
  }
}
