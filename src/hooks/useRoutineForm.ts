import { useState, useCallback } from 'react';
import type {
  RoutineItem,
  RoutineItemInput,
  RoutineItemLabel,
  ScheduleableBlock,
} from '@/lib/db/query-types';
import { parseAmount, routineItemKind } from '@/lib/utils/routine-items';

export interface DraftRoutineItem {
  /** Local-only React key */
  key: string;
  name: string;
  entryTypeId: number | null;
  /** Carried alongside the id so validation needs no entry type lookup. */
  entryTypeName: string | null;
  /** At most one label: an item pre-fills a single label. */
  labels: RoutineItemLabel[];
  /** Amount text as typed; only meaningful for Hydration. */
  amount: string;
  prescribedDetail: string;
  instructionNote: string;
  /**
   * True once the type, label or amount has been set, changed or removed in
   * this edit. Only then does the type's label or amount requirement apply, so
   * an untouched item saved before items pre-filled entries never blocks Save
   * (docs/decisions.md).
   */
  prefillTouched: boolean;
  /**
   * The name last filled in from a picked label. While the name still equals
   * it, picking another label renames the item; once the user types their
   * own name, it stays.
   */
  autoName: string;
}

export function makeDraftItem(): DraftRoutineItem {
  return {
    key: Date.now().toString() + Math.random().toString(36).slice(2),
    name: '',
    entryTypeId: null,
    entryTypeName: null,
    labels: [],
    amount: '',
    prescribedDetail: '',
    instructionNote: '',
    prefillTouched: false,
    autoName: '',
  };
}

export function draftFromRoutineItem(item: RoutineItem): DraftRoutineItem {
  return {
    key: String(item.id),
    name: item.name,
    entryTypeId: item.entryTypeId,
    entryTypeName: item.entryTypeName,
    labels: item.labels,
    amount: item.numericValue != null ? String(item.numericValue) : '',
    prescribedDetail: item.prescribedDetail ?? '',
    instructionNote: item.instructionNote ?? '',
    prefillTouched: false,
    autoName: item.labels[0]?.name ?? '',
  };
}

/**
 * Whether an item is ready to save: it has a name and a type, and, if its
 * type was set or changed in this edit, what that type pre-fills (a label for
 * Nourish, Journey and Attune, an amount for Replenish).
 */
export function isDraftItemComplete(item: DraftRoutineItem): boolean {
  if (item.name.trim().length === 0 || item.entryTypeId === null) return false;
  return !needsPrefill(item);
}

/**
 * True when the item's type was set or changed in this edit and it is still
 * missing what that type pre-fills. Untouched items loaded from storage never
 * need it (docs/decisions.md, 2026-12-03).
 */
export function needsPrefill(item: DraftRoutineItem): boolean {
  if (!item.prefillTouched || item.entryTypeId === null) return false;
  switch (routineItemKind(item.entryTypeName)) {
    case 'label':
    case 'state':
      return item.labels.length === 0;
    case 'amount':
      return parseAmount(item.amount) === null;
    default:
      return false;
  }
}

export function toRoutineItemInputs(items: DraftRoutineItem[]): RoutineItemInput[] {
  return items
    .filter((item): item is DraftRoutineItem & { entryTypeId: number } => item.entryTypeId !== null)
    .map((item) => ({
      name: item.name.trim(),
      entryTypeId: item.entryTypeId,
      labelIds: item.labels.length ? item.labels.map((l) => l.id) : undefined,
      numericValue: routineItemKind(item.entryTypeName) === 'amount' ? parseAmount(item.amount) : null,
      prescribedDetail: item.prescribedDetail.trim() || null,
      instructionNote: item.instructionNote.trim() || null,
    }));
}

export interface UseRoutineFormResult {
  name: string;
  setName: (v: string) => void;
  selectedBlocks: Set<ScheduleableBlock>;
  setSelectedBlocks: React.Dispatch<React.SetStateAction<Set<ScheduleableBlock>>>;
  toggleBlock: (block: ScheduleableBlock) => void;
  associatedFocusId: number | undefined;
  setAssociatedFocusId: (id: number | undefined) => void;
  frequencyNote: string;
  setFrequencyNote: (v: string) => void;
  items: DraftRoutineItem[];
  setItems: React.Dispatch<React.SetStateAction<DraftRoutineItem[]>>;
  addItem: () => void;
  removeItem: (key: string) => void;
  moveItem: (index: number, direction: 'up' | 'down') => void;
  updateItem: (key: string, patch: Partial<DraftRoutineItem>) => void;
  canSave: boolean;
}

export function useRoutineForm(): UseRoutineFormResult {
  const [name, setName] = useState('');
  const [selectedBlocks, setSelectedBlocks] = useState<Set<ScheduleableBlock>>(new Set());
  const [associatedFocusId, setAssociatedFocusId] = useState<number | undefined>(undefined);
  const [frequencyNote, setFrequencyNote] = useState('');
  const [items, setItems] = useState<DraftRoutineItem[]>([]);

  const toggleBlock = useCallback((block: ScheduleableBlock) => {
    setSelectedBlocks((prev) => {
      const next = new Set(prev);
      if (next.has(block)) {
        next.delete(block);
      } else {
        next.add(block);
      }
      return next;
    });
  }, []);

  const addItem = useCallback(() => {
    setItems((prev) => [...prev, makeDraftItem()]);
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const moveItem = useCallback((index: number, direction: 'up' | 'down') => {
    setItems((prev) => {
      const next = [...prev];
      const swapIndex = direction === 'up' ? index - 1 : index + 1;
      if (swapIndex < 0 || swapIndex >= next.length) return prev;
      [next[index], next[swapIndex]] = [next[swapIndex], next[index]];
      return next;
    });
  }, []);

  const updateItem = useCallback((key: string, patch: Partial<DraftRoutineItem>) => {
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  }, []);

  const trimmedName = name.trim();
  const canSave = trimmedName.length > 0 && items.every(isDraftItemComplete);

  return {
    name,
    setName,
    selectedBlocks,
    setSelectedBlocks,
    toggleBlock,
    associatedFocusId,
    setAssociatedFocusId,
    frequencyNote,
    setFrequencyNote,
    items,
    setItems,
    addItem,
    removeItem,
    moveItem,
    updateItem,
    canSave,
  };
}
