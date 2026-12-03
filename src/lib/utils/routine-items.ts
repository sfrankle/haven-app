import { HYDRATION_DEFAULT_AMOUNT, HYDRATION_UNIT } from '@/constants/hydration';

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
  /** For `amount` types: the unit, the amount a new item starts at, and its default name. */
  amount?: { unit: string; defaultValue: string; defaultName: string };
}

/** Entry types a new Routine item can be, and what each pre-fills. */
const ROUTINE_ITEM_TYPES: Record<string, RoutineItemTypeRule> = {
  Food: { kind: 'label', detail: true, searchPlaceholder: 'Search foods' },
  Hydration: {
    kind: 'amount',
    detail: false,
    amount: { unit: HYDRATION_UNIT, defaultValue: HYDRATION_DEFAULT_AMOUNT, defaultName: 'Water' },
  },
  Activity: { kind: 'label', detail: true, searchPlaceholder: 'Search activities' },
  Physical: { kind: 'state', detail: false, searchPlaceholder: 'Search sensations' },
};

/** The rule for an offered type; undefined for no type, a legacy type or an unknown one. */
export function routineItemRule(entryTypeName: string | null): RoutineItemTypeRule | undefined {
  if (entryTypeName === null) return undefined;
  return Object.prototype.hasOwnProperty.call(ROUTINE_ITEM_TYPES, entryTypeName)
    ? ROUTINE_ITEM_TYPES[entryTypeName]
    : undefined;
}

export function routineItemKind(entryTypeName: string | null): RoutineItemKind | null {
  if (entryTypeName === null) return null;
  return routineItemRule(entryTypeName)?.kind ?? 'legacy';
}

export function isOfferedItemType(entryTypeName: string): boolean {
  return routineItemRule(entryTypeName) !== undefined;
}

/** Whether new items of this type get the "What to do or take" detail field. */
export function supportsDetail(entryTypeName: string | null): boolean {
  return routineItemRule(entryTypeName)?.detail ?? false;
}

/** Placeholder for an item's label search box. */
export function itemSearchPlaceholder(entryTypeName: string | null): string {
  return routineItemRule(entryTypeName)?.searchPlaceholder ?? 'Search';
}

/** An item's pre-filled amount with its type's unit, e.g. "16 oz"; null when it has none. */
export function formatItemAmount(entryTypeName: string | null, value: number | null): string | null {
  const unit = routineItemRule(entryTypeName)?.amount?.unit;
  return unit !== undefined && value != null ? `${value} ${unit}` : null;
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
