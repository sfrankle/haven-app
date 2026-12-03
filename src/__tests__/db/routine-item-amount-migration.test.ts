/**
 * Data integrity test for v10__routine-item-amount.sql.
 *
 * v0.3.0-alpha.1 shipped v9 and is installed with real routines in it, so this
 * starts from a database migrated only through v9, fills it with alpha.1-shaped
 * data, applies v10, and proves nothing that was there before changed.
 */
import Database from 'better-sqlite3';
import {
  openTestDb,
  applyAllMigrations,
  applyMigration,
  entryTypeId,
  anyLabelId,
} from '../../lib/db/test-helpers';
import { createAdapter } from './adapter';
import { completeRoutine, getRoutineItems } from '../../lib/db/queries';

const V9 = 'v9__routine-tables.sql';
const V10 = 'v10__routine-item-amount.sql';
const TS = '2026-11-20T08:00:00-08:00';

/** Every table whose rows alpha.1 Routines could have written or referenced. */
const SNAPSHOT_TABLES = [
  'focus',
  'routine',
  'routine_entry_type',
  'routine_entry_type_label',
  'routine_time_block',
  'routine_completion',
  'entry',
  'entry_label',
  'entry_focus',
  'label',
] as const;

type Row = Record<string, unknown>;

function snapshot(db: Database.Database): Record<string, Row[]> {
  const out: Record<string, Row[]> = {};
  for (const table of SNAPSHOT_TABLES) {
    out[table] = db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Row[];
  }
  return out;
}

function columnsOf(db: Database.Database, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name);
}

/** Inserts the alpha.1-shaped data set. Returns ids the assertions need. */
function seedAlphaData(db: Database.Database) {
  const focusId = Number(
    db.prepare(`INSERT INTO focus (name, archived, sort_order, created_at) VALUES ('Mornings', 0, 0, ?)`).run(TS)
      .lastInsertRowid,
  );

  const insertRoutine = db.prepare(
    `INSERT INTO routine (name, associated_focus_id, frequency_note, sort_order, archived, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const morning = Number(insertRoutine.run('Morning', focusId, 'Weekdays', 0, 0, TS, TS).lastInsertRowid);
  const oldOne = Number(insertRoutine.run('Old one', null, null, 1, 1, TS, TS).lastInsertRowid);

  const insertBlock = db.prepare(`INSERT INTO routine_time_block (routine_id, time_block) VALUES (?, ?)`);
  insertBlock.run(morning, 'Morning');
  insertBlock.run(morning, 'Midday');
  insertBlock.run(oldOne, 'Evening');

  const insertItem = db.prepare(
    `INSERT INTO routine_entry_type
       (routine_id, name, entry_type_id, prescribed_detail, instruction_note, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const food = entryTypeId(db, 'Food');
  const items = {
    foodLabelled: Number(insertItem.run(morning, 'Oats', food, 'One bowl', 'Before coffee', 0, TS, TS).lastInsertRowid),
    foodBare: Number(insertItem.run(morning, 'Breakfast', food, null, null, 1, TS, TS).lastInsertRowid),
    water: Number(insertItem.run(morning, 'Water', entryTypeId(db, 'Hydration'), null, null, 2, TS, TS).lastInsertRowid),
    walk: Number(insertItem.run(morning, 'Walk', entryTypeId(db, 'Activity'), '20 minutes', null, 3, TS, TS).lastInsertRowid),
    body: Number(insertItem.run(morning, 'Body check', entryTypeId(db, 'Physical'), null, null, 4, TS, TS).lastInsertRowid),
    sleep: Number(insertItem.run(oldOne, 'Sleep', entryTypeId(db, 'Sleep'), null, 'Lights out', 0, TS, TS).lastInsertRowid),
    feeling: Number(insertItem.run(oldOne, 'Feeling', entryTypeId(db, 'Emotion'), 'A word', null, 1, TS, TS).lastInsertRowid),
  };

  const foodLabel = anyLabelId(db, 'Food');
  db.prepare(`INSERT INTO routine_entry_type_label (routine_entry_type_id, label_id) VALUES (?, ?)`).run(
    items.foodLabelled,
    foodLabel,
  );

  const completion = Number(
    db.prepare(`INSERT INTO routine_completion (routine_id, created_at) VALUES (?, ?)`).run(morning, TS).lastInsertRowid,
  );

  const insertEntry = db.prepare(
    `INSERT INTO entry (entry_type_id, source_type, timestamp, created_at, numeric_value, notes, routine_id, routine_completion_id)
     VALUES (?, 'log', ?, ?, ?, ?, ?, ?)`,
  );
  // alpha.1 completions: no amount, shared note copied to every entry.
  const routineFoodEntry = Number(insertEntry.run(food, TS, TS, null, 'slow start', morning, completion).lastInsertRowid);
  const routineWaterEntry = Number(
    insertEntry.run(entryTypeId(db, 'Hydration'), TS, TS, null, 'slow start', morning, completion).lastInsertRowid,
  );
  db.prepare(`INSERT INTO entry_label (entry_id, label_id) VALUES (?, ?)`).run(routineFoodEntry, foodLabel);
  db.prepare(`INSERT INTO entry_focus (entry_id, focus_id) VALUES (?, ?)`).run(routineFoodEntry, focusId);
  db.prepare(`INSERT INTO entry_focus (entry_id, focus_id) VALUES (?, ?)`).run(routineWaterEntry, focusId);

  // A plain hand-logged entry, outside any routine.
  insertEntry.run(entryTypeId(db, 'Hydration'), TS, TS, 12, null, null, null);

  return { morning, oldOne, items, foodLabel };
}

describe('v10 routine item amount migration', () => {
  let db: Database.Database;
  let before: Record<string, Row[]>;
  let seeded: ReturnType<typeof seedAlphaData>;

  beforeEach(() => {
    db = openTestDb();
    applyAllMigrations(db, { through: V9 });
    seeded = seedAlphaData(db);
    before = snapshot(db);
    applyMigration(db, V10);
  });

  afterEach(() => {
    db.close();
  });

  it('starts from a v9 database without the column', () => {
    const fresh = openTestDb();
    applyAllMigrations(fresh, { through: V9 });
    expect(columnsOf(fresh, 'routine_entry_type')).not.toContain('numeric_value');
    fresh.close();
  });

  it('adds a nullable numeric_value REAL column to routine_entry_type', () => {
    const cols = db.prepare(`PRAGMA table_info(routine_entry_type)`).all() as {
      name: string;
      type: string;
      notnull: number;
      dflt_value: unknown;
    }[];
    const col = cols.find((c) => c.name === 'numeric_value');
    expect(col).toEqual(expect.objectContaining({ type: 'REAL', notnull: 0, dflt_value: null }));
  });

  it('keeps every pre-existing row and column value unchanged', () => {
    const after = snapshot(db);
    for (const table of SNAPSHOT_TABLES) {
      expect(after[table]).toHaveLength(before[table].length);
      const stripped = after[table].map((row) => {
        if (table !== 'routine_entry_type') return row;
        const { numeric_value: _ignored, ...rest } = row;
        return rest;
      });
      expect(stripped).toEqual(before[table]);
    }
  });

  it('leaves numeric_value NULL on every existing routine item', () => {
    const values = db.prepare(`SELECT numeric_value FROM routine_entry_type`).all() as { numeric_value: unknown }[];
    expect(values).toHaveLength(Object.keys(seeded.items).length);
    expect(values.every((v) => v.numeric_value === null)).toBe(true);
  });

  it('leaves no foreign key violations', () => {
    expect(db.prepare(`PRAGMA foreign_key_check`).all()).toEqual([]);
  });

  it('tolerates being re-applied by the test helper without changing data', () => {
    const afterFirst = snapshot(db);
    applyMigration(db, V10);
    expect(snapshot(db)).toEqual(afterFirst);
  });

  it('reads legacy items with no amount and their stored labels', async () => {
    const items = await getRoutineItems(createAdapter(db), seeded.morning);
    expect(items.map((i) => i.name)).toEqual(['Oats', 'Breakfast', 'Water', 'Walk', 'Body check']);
    expect(items.every((i) => i.numericValue === null)).toBe(true);
    expect(items[0].labelIds).toEqual([seeded.foodLabel]);
    expect(items[0].labels).toEqual([
      { id: seeded.foodLabel, name: expect.any(String), parentName: null, categoryName: expect.anything() },
    ]);
    expect(items[1].labels).toEqual([]);
  });

  it('completes legacy items, writing entries with no amount', async () => {
    const adapted = createAdapter(db);
    const items = await getRoutineItems(adapted, seeded.oldOne);
    const completionId = await completeRoutine(adapted, {
      routineId: seeded.oldOne,
      associatedFocusId: null,
      checkedItems: items.map((i) => ({
        entryTypeId: i.entryTypeId,
        labelIds: i.labelIds,
        numericValue: i.numericValue,
        prescribedDetail: i.prescribedDetail,
      })),
      notes: null,
      timestamp: TS,
    });

    const entries = db
      .prepare(`SELECT numeric_value, notes FROM entry WHERE routine_completion_id = ? ORDER BY id`)
      .all(completionId);
    expect(entries).toEqual([
      { numeric_value: null, notes: null },
      { numeric_value: null, notes: 'A word' },
    ]);
  });
});
