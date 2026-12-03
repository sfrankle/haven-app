import { act, renderHook } from '@testing-library/react-native';
import {
  draftFromRoutineItem,
  isDraftItemComplete,
  makeDraftItem,
  needsPrefill,
  toRoutineItemInputs,
  useRoutineForm,
  type DraftRoutineItem,
} from '../useRoutineForm';
import type { RoutineItem } from '@/lib/db/query-types';

const OATS = { id: 30, name: 'Oats', parentName: null, categoryName: 'Grains' };
const CRAMPING = { id: 40, name: 'Cramping', parentName: 'Gut', categoryName: null };

function draft(overrides: Partial<DraftRoutineItem>): DraftRoutineItem {
  return { ...makeDraftItem(), name: 'Item', ...overrides };
}

function stored(overrides: Partial<RoutineItem>): RoutineItem {
  return {
    id: 1,
    routineId: 42,
    name: 'Item',
    entryTypeId: 3,
    entryTypeName: 'Food',
    entryTypeTitle: 'Nourish',
    prescribedDetail: null,
    instructionNote: null,
    sortOrder: 0,
    numericValue: null,
    labels: [],
    labelIds: [],
    ...overrides,
  };
}

describe('makeDraftItem', () => {
  it('starts with no type, labels or amount', () => {
    expect(makeDraftItem()).toEqual(
      expect.objectContaining({
        name: '',
        entryTypeId: null,
        entryTypeName: null,
        labels: [],
        amount: '',
        prefillTouched: false,
        autoName: '',
      }),
    );
  });
});

describe('isDraftItemComplete', () => {
  it('needs a name and a type', () => {
    expect(isDraftItemComplete(draft({ name: '  ', entryTypeId: 3, entryTypeName: 'Food', labels: [OATS] }))).toBe(false);
    expect(isDraftItemComplete(draft({ entryTypeId: null }))).toBe(false);
  });

  describe('when the type, label or amount was touched in this edit', () => {
    it.each(['Food', 'Activity', 'Physical'])('%s needs a label', (name) => {
      const base = { entryTypeId: 9, entryTypeName: name, prefillTouched: true };
      expect(isDraftItemComplete(draft({ ...base, labels: [] }))).toBe(false);
      expect(isDraftItemComplete(draft({ ...base, labels: [name === 'Physical' ? CRAMPING : OATS] }))).toBe(true);
    });

    it('Hydration needs an amount above zero', () => {
      const base = { entryTypeId: 2, entryTypeName: 'Hydration', prefillTouched: true };
      expect(isDraftItemComplete(draft({ ...base, amount: '' }))).toBe(false);
      expect(isDraftItemComplete(draft({ ...base, amount: '0' }))).toBe(false);
      expect(isDraftItemComplete(draft({ ...base, amount: 'abc' }))).toBe(false);
      expect(isDraftItemComplete(draft({ ...base, amount: '16' }))).toBe(true);
    });
  });

  describe('when the item is untouched from storage', () => {
    it('a legacy Food item with no label is complete', () => {
      const item = draftFromRoutineItem(stored({ entryTypeName: 'Food' }));
      expect(isDraftItemComplete(item)).toBe(true);
    });

    it('a legacy Hydration item with no amount is complete', () => {
      const item = draftFromRoutineItem(stored({ entryTypeId: 2, entryTypeName: 'Hydration' }));
      expect(isDraftItemComplete(item)).toBe(true);
    });

    it.each(['Sleep', 'Emotion'])('a legacy %s item is complete', (name) => {
      expect(isDraftItemComplete(draftFromRoutineItem(stored({ entryTypeName: name })))).toBe(true);
    });
  });

  it.each(['Sleep', 'Emotion'])('%s never has a type-specific requirement', (name) => {
    expect(isDraftItemComplete(draft({ entryTypeId: 1, entryTypeName: name, prefillTouched: true }))).toBe(true);
  });
});

describe('needsPrefill', () => {
  it('is true only for a touched item missing its label or amount', () => {
    expect(needsPrefill(draft({ entryTypeId: 3, entryTypeName: 'Food', prefillTouched: true }))).toBe(true);
    expect(needsPrefill(draft({ entryTypeId: 3, entryTypeName: 'Food', prefillTouched: true, labels: [OATS] }))).toBe(false);
    expect(needsPrefill(draft({ entryTypeId: 2, entryTypeName: 'Hydration', prefillTouched: true, amount: '' }))).toBe(true);
    expect(needsPrefill(draft({ entryTypeId: 3, entryTypeName: 'Food', prefillTouched: false }))).toBe(false);
    expect(needsPrefill(draft({ entryTypeId: 1, entryTypeName: 'Sleep', prefillTouched: true }))).toBe(false);
  });

  it('does not depend on the item name', () => {
    expect(needsPrefill(draft({ name: '', entryTypeId: 3, entryTypeName: 'Food', prefillTouched: true }))).toBe(true);
  });
});

describe('draftFromRoutineItem', () => {
  it('round-trips amount, labels and type name, with the item untouched', () => {
    const item = draftFromRoutineItem(
      stored({
        entryTypeId: 2,
        entryTypeName: 'Hydration',
        numericValue: 12.5,
        labels: [OATS],
        labelIds: [OATS.id],
        prescribedDetail: 'Big glass',
      }),
    );
    expect(item).toEqual(
      expect.objectContaining({
        entryTypeId: 2,
        entryTypeName: 'Hydration',
        amount: '12.5',
        labels: [OATS],
        prescribedDetail: 'Big glass',
        prefillTouched: false,
        autoName: 'Oats',
      }),
    );
  });

  it('maps a null amount to an empty string', () => {
    expect(draftFromRoutineItem(stored({})).amount).toBe('');
  });
});

describe('toRoutineItemInputs', () => {
  it('emits labelIds from labels and numericValue only for Hydration', () => {
    const inputs = toRoutineItemInputs([
      draft({ name: 'Oats', entryTypeId: 3, entryTypeName: 'Food', labels: [OATS], amount: '16' }),
      draft({ name: 'Water', entryTypeId: 2, entryTypeName: 'Hydration', amount: '16' }),
      draft({ name: 'Water', entryTypeId: 2, entryTypeName: 'Hydration', amount: '' }),
    ]);
    expect(inputs).toEqual([
      expect.objectContaining({ name: 'Oats', labelIds: [30], numericValue: null }),
      expect.objectContaining({ name: 'Water', labelIds: undefined, numericValue: 16 }),
      expect.objectContaining({ name: 'Water', labelIds: undefined, numericValue: null }),
    ]);
  });

  it('drops items without a type', () => {
    expect(toRoutineItemInputs([draft({ entryTypeId: null })])).toEqual([]);
  });
});

describe('useRoutineForm canSave', () => {
  it('hides Save until a newly typed Food item has a label', () => {
    const { result } = renderHook(() => useRoutineForm());
    act(() => {
      result.current.setName('Morning');
      result.current.setItems([draft({ key: 'a', name: 'Oats', entryTypeId: 3, entryTypeName: 'Food', prefillTouched: true })]);
    });
    expect(result.current.canSave).toBe(false);

    act(() => {
      result.current.updateItem('a', { labels: [OATS] });
    });
    expect(result.current.canSave).toBe(true);
  });

  it('allows Save with an untouched legacy label-less item', () => {
    const { result } = renderHook(() => useRoutineForm());
    act(() => {
      result.current.setName('Renamed');
      result.current.setItems([draftFromRoutineItem(stored({ entryTypeName: 'Food' }))]);
    });
    expect(result.current.canSave).toBe(true);
  });
});
