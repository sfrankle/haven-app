import {
  ROUTINE_ITEM_TYPE_NAMES,
  composeRoutineEntryNotes,
  isOfferedItemType,
  parseAmount,
  routineItemKind,
  supportsDetail,
} from '../routine-items';

describe('routineItemKind', () => {
  it.each([
    ['Hydration', 'amount'],
    ['Food', 'label'],
    ['Activity', 'label'],
    ['Physical', 'state'],
    ['Sleep', 'legacy'],
    ['Emotion', 'legacy'],
    ['Something new', 'legacy'],
  ])('%s -> %s', (name, kind) => {
    expect(routineItemKind(name)).toBe(kind);
  });

  it('returns null when no type is chosen', () => {
    expect(routineItemKind(null)).toBeNull();
  });
});

describe('isOfferedItemType', () => {
  it('offers Food, Hydration, Activity and Physical', () => {
    for (const name of ROUTINE_ITEM_TYPE_NAMES) {
      expect(isOfferedItemType(name)).toBe(true);
    }
    expect([...ROUTINE_ITEM_TYPE_NAMES].sort()).toEqual(['Activity', 'Food', 'Hydration', 'Physical']);
  });

  it('does not offer Sleep or Emotion', () => {
    expect(isOfferedItemType('Sleep')).toBe(false);
    expect(isOfferedItemType('Emotion')).toBe(false);
  });
});

describe('supportsDetail', () => {
  it('is true only for Food and Activity', () => {
    expect(supportsDetail('Food')).toBe(true);
    expect(supportsDetail('Activity')).toBe(true);
    expect(supportsDetail('Hydration')).toBe(false);
    expect(supportsDetail('Physical')).toBe(false);
    expect(supportsDetail('Sleep')).toBe(false);
    expect(supportsDetail('Emotion')).toBe(false);
    expect(supportsDetail(null)).toBe(false);
  });
});

describe('parseAmount', () => {
  it.each([
    ['16', 16],
    ['12.5', 12.5],
    [' 8 ', 8],
    ['0', null],
    ['', null],
    ['   ', null],
    ['abc', null],
    ['-5', null],
    ['Infinity', null],
  ])('%p -> %p', (text, expected) => {
    expect(parseAmount(text)).toBe(expected);
  });
});

describe('composeRoutineEntryNotes', () => {
  it('uses the detail alone', () => {
    expect(composeRoutineEntryNotes('2 capsules', null)).toBe('2 capsules');
  });

  it('uses the shared note alone', () => {
    expect(composeRoutineEntryNotes(null, 'felt rushed')).toBe('felt rushed');
  });

  it('puts the detail first, then the shared note, on separate lines', () => {
    expect(composeRoutineEntryNotes('20 minutes', 'felt rushed')).toBe('20 minutes\nfelt rushed');
  });

  it('returns null when both are empty', () => {
    expect(composeRoutineEntryNotes(null, null)).toBeNull();
    expect(composeRoutineEntryNotes('', '')).toBeNull();
  });

  it('trims and drops whitespace-only parts', () => {
    expect(composeRoutineEntryNotes('  ', ' felt rushed ')).toBe('felt rushed');
    expect(composeRoutineEntryNotes(' 20 minutes ', '   ')).toBe('20 minutes');
    expect(composeRoutineEntryNotes('  ', '\n')).toBeNull();
  });
});
