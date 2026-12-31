/**
 * Migration manifest — lists every .sql file in version order.
 * The runner in migrate.ts uses the array index + 1 as the user_version.
 *
 * To add a migration: create vN__description.sql, append it here (both the
 * require() call and the migrations array), and add the filename to
 * MIGRATION_FILES in lib/db/test-helpers.ts in the same position.
 * sql-loader.js (registered in metro.config.js) makes Metro serve .sql files
 * as string modules.
 *
 * CONTRACT: the runner applies each migration once, atomically with its
 * version write. A .sql file must not contain transaction control (BEGIN,
 * COMMIT, ROLLBACK) or VACUUM, and seed rows must use `INSERT OR IGNORE`
 * (not bare `INSERT`) so they never overwrite user data.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const v1Schema = require('./v1__schema.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v2Seed = require('./v2__seed-base.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v3Seed = require('./v3__seed-food.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v4Seed = require('./v4__seed-fodmap.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v5Seed = require('./v5__seed-emotions.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v6Seed = require('./v6__seed-activity.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v7Seed = require('./v7__seed-physical.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v8Focus = require('./v8__focus-tables.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v9Routine = require('./v9__routine-tables.sql') as string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const v10RoutineItemAmount = require('./v10__routine-item-amount.sql') as string;

export const migrations: string[] = [
  v1Schema,
  v2Seed,
  v3Seed,
  v4Seed,
  v5Seed,
  v6Seed,
  v7Seed,
  v8Focus,
  v9Routine,
  v10RoutineItemAmount,
];
