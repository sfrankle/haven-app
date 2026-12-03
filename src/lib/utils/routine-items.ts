/**
 * Rules for Routine items, which are pre-filled log entries for their type.
 * The item editor, the form validation and the completion write all read
 * from here so the per-type rules live in one place.
 *
 * Types are matched by `entry_type.name`, never by id.
 */

/**
 * What an item of a given type pre-fills:
 * - `amount`: a numeric amount (Replenish).
 * - `label`: one label (Nourish, Journey).
 * - `state`: one physical state label, no energy or severity (Attune).
 * - `legacy`: nothing type-specific (Slumber/Unveil items made before these
 *   types stopped being offered, or any unknown type).
 */
export type RoutineItemKind = 'amount' | 'label' | 'state' | 'legacy';

interface RoutineItemTypeRule {
  kind: Exclude<RoutineItemKind, 'legacy'>;
  /** Whether items of this type get the "What to do or take" detail field. */
  detail: boolean;
  /** Placeholder for the label search box; absent for types without one. */
  searchPlaceholder?: string;
}

/** Entry types a new Routine item can be, and what each pre-fills. */
const ROUTINE_ITEM_TYPES: Record<string, RoutineItemTypeRule> = {
  Food: { kind: 'label', detail: true, searchPlaceholder: 'Search foods' },
  Hydration: { kind: 'amount', detail: false },
  Activity: { kind: 'label', detail: true, searchPlaceholder: 'Search activities' },
  Physical: { kind: 'state', detail: false, searchPlaceholder: 'Search sensations' },
};

export const ROUTINE_ITEM_TYPE_NAMES: readonly string[] = Object.keys(ROUTINE_ITEM_TYPES);

export function routineItemKind(entryTypeName: string | null): RoutineItemKind | null {
  if (entryTypeName === null) return null;
  return ROUTINE_ITEM_TYPES[entryTypeName]?.kind ?? 'legacy';
}

export function isOfferedItemType(entryTypeName: string): boolean {
  return Object.prototype.hasOwnProperty.call(ROUTINE_ITEM_TYPES, entryTypeName);
}

/** Whether new items of this type get the "What to do or take" detail field. */
export function supportsDetail(entryTypeName: string | null): boolean {
  return entryTypeName !== null && (ROUTINE_ITEM_TYPES[entryTypeName]?.detail ?? false);
}

/** Placeholder for an item's label search box. */
export function itemSearchPlaceholder(entryTypeName: string | null): string {
  return (entryTypeName !== null && ROUTINE_ITEM_TYPES[entryTypeName]?.searchPlaceholder) || 'Search';
}

/** Parses amount text from a numeric input; a finite number above zero, else null. */
export function parseAmount(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * The notes written to each entry a Routine completion creates: the item's
 * prescribed detail, then the completion's shared note, one per line.
 * Empty parts are dropped; null when nothing remains.
 */
export function composeRoutineEntryNotes(
  detail: string | null,
  shared: string | null,
): string | null {
  const parts = [detail, shared]
    .map((part) => (part ?? '').trim())
    .filter((part) => part !== '');
  return parts.length > 0 ? parts.join('\n') : null;
}
