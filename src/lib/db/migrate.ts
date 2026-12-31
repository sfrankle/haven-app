/** The part of expo-sqlite's SQLiteDatabase the migration runner uses. */
export interface MigrationDb {
  getFirstAsync<T>(sql: string): Promise<T | null>;
  execAsync(sql: string): Promise<void>;
  withTransactionAsync(fn: () => Promise<void>): Promise<void>;
}

export async function runMigrations(db: MigrationDb, migrations: string[]): Promise<void> {
  const result = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  for (let i = result?.user_version ?? 0; i < migrations.length; i++) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(migrations[i]);
    });
    await db.execAsync(`PRAGMA user_version = ${i + 1}`);
  }
}
