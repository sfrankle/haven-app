import React, { useState } from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import type { EntryType, Label, PhysicalStateLabel } from '@/lib/db/query-types';
import * as queries from '@/lib/db/queries';

jest.mock('@/lib/db/queries', () => ({
  getLabels: jest.fn(),
  getPhysicalStateLabels: jest.fn(),
  createLabel: jest.fn(),
}));

jest.mock('@/lib/db/database', () => ({
  getDb: jest.fn().mockResolvedValue({}),
}));

// eslint-disable-next-line import/first
import { RoutineItemEditor } from '../RoutineItemEditor';
// eslint-disable-next-line import/first
import { makeDraftItem, type DraftRoutineItem } from '@/hooks/useRoutineForm';

function makeEntryType(id: number, name: string, title: string): EntryType {
  return { id, name, title, icon: null, prompt: null, measurementType: 'label_select' };
}

// Seed order: Sleep 1, Hydration 2, Food 3, Emotion 4, Physical 5, Activity 6.
const SLEEP = makeEntryType(1, 'Sleep', 'Slumber');
const HYDRATION = makeEntryType(2, 'Hydration', 'Replenish');
const FOOD = makeEntryType(3, 'Food', 'Nourish');
const EMOTION = makeEntryType(4, 'Emotion', 'Unveil');
const PHYSICAL = makeEntryType(5, 'Physical', 'Attune');
const ACTIVITY = makeEntryType(6, 'Activity', 'Journey');
const ALL_TYPES = [SLEEP, HYDRATION, FOOD, EMOTION, PHYSICAL, ACTIVITY];

function makeLabel(id: number, name: string, entryTypeId: number): Label {
  return { id, entryTypeId, name, parentId: null, categoryId: null, categoryName: null, sortOrder: id };
}

const OATS = makeLabel(30, 'Oats', 3);
const EGGS = makeLabel(31, 'Eggs', 3);
const WALK = makeLabel(60, 'Walk', 6);
const CRAMPING: PhysicalStateLabel = { ...makeLabel(50, 'Cramping', 5), parentId: 2, parentName: 'Gut' };

const P = 'routine-item-0';

/** Holds the draft in state so patches apply the way the screens apply them. */
function Harness({ initial, onChange }: { initial: DraftRoutineItem; onChange?: (item: DraftRoutineItem) => void }) {
  const [item, setItem] = useState(initial);
  return (
    <RoutineItemEditor
      index={0}
      item={item}
      entryTypes={ALL_TYPES}
      totalItems={1}
      testIDPrefix={P}
      onUpdate={(patch) => {
        setItem((prev) => {
          const next = { ...prev, ...patch };
          onChange?.(next);
          return next;
        });
      }}
      onRemove={jest.fn()}
      onMoveUp={jest.fn()}
      onMoveDown={jest.fn()}
    />
  );
}

function draft(overrides: Partial<DraftRoutineItem> = {}): DraftRoutineItem {
  return { ...makeDraftItem(), ...overrides };
}

describe('RoutineItemEditor', () => {
  const mockGetLabels = jest.mocked(queries.getLabels);
  const mockGetPhysicalStateLabels = jest.mocked(queries.getPhysicalStateLabels);

  beforeEach(() => {
    jest.clearAllMocks();
    mockGetLabels.mockImplementation(async (_db, entryTypeId) =>
      entryTypeId === ACTIVITY.id ? [WALK] : [OATS, EGGS],
    );
    mockGetPhysicalStateLabels.mockResolvedValue([CRAMPING]);
  });

  it('offers Nourish, Replenish, Journey and Attune, but not Slumber or Unveil, for a new item', () => {
    const { getByTestId, queryByTestId } = render(<Harness initial={draft()} />);
    for (const t of [HYDRATION, FOOD, PHYSICAL, ACTIVITY]) {
      expect(getByTestId(`${P}-entry-type-${t.id}`)).toBeTruthy();
    }
    expect(queryByTestId(`${P}-entry-type-${SLEEP.id}`)).toBeNull();
    expect(queryByTestId(`${P}-entry-type-${EMOTION.id}`)).toBeNull();
  });

  it('keeps a legacy Slumber item\'s type visible and selected', () => {
    const { getByTestId, queryByTestId } = render(
      <Harness initial={draft({ name: 'Sleep', entryTypeId: SLEEP.id, entryTypeName: 'Sleep' })} />,
    );
    expect(getByTestId(`${P}-entry-type-${SLEEP.id}`).props.accessibilityState).toEqual({ selected: true });
    expect(queryByTestId(`${P}-entry-type-${EMOTION.id}`)).toBeNull();
  });

  it('Replenish shows an amount prefilled with 16 oz, names an empty item Water, and has no detail field', () => {
    const { getByTestId, getByText, queryByTestId } = render(<Harness initial={draft()} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${HYDRATION.id}`));
    expect(getByTestId(`${P}-amount-input`).props.value).toBe('16');
    expect(getByText('oz')).toBeTruthy();
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Water');
    expect(queryByTestId(`${P}-prescribed-detail`)).toBeNull();
    expect(queryByTestId(`${P}-label-search`)).toBeNull();
  });

  it('Replenish keeps a name the user already typed', () => {
    const { getByTestId } = render(<Harness initial={draft({ name: 'Big glass' })} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${HYDRATION.id}`));
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Big glass');
  });

  it.each([
    ['Nourish', FOOD, 'Search foods'],
    ['Journey', ACTIVITY, 'Search activities'],
  ])('%s shows a label search and the detail field', (_title, type, placeholder) => {
    const { getByTestId } = render(<Harness initial={draft()} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${type.id}`));
    expect(getByTestId(`${P}-label-search`).props.placeholder).toBe(placeholder);
    expect(getByTestId(`${P}-prescribed-detail`)).toBeTruthy();
  });

  it('Attune shows a sensation search and no detail field, energy or severity', () => {
    const { getByTestId, queryByTestId } = render(<Harness initial={draft()} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${PHYSICAL.id}`));
    expect(getByTestId(`${P}-label-search`).props.placeholder).toBe('Search sensations');
    expect(queryByTestId(`${P}-prescribed-detail`)).toBeNull();
    expect(queryByTestId('energy-slider')).toBeNull();
    expect(queryByTestId(`${P}-severity-row`)).toBeNull();
  });

  it('picking a label shows it as a chip, hides the search and fills an empty name', async () => {
    const onChange = jest.fn();
    const { getByTestId, queryByTestId, findByTestId } = render(<Harness initial={draft()} onChange={onChange} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${OATS.id}`));

    expect(getByTestId(`${P}-label-chip-${OATS.id}`)).toBeTruthy();
    expect(queryByTestId(`${P}-label-search`)).toBeNull();
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Oats');
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ labels: [{ id: OATS.id, name: 'Oats', parentName: null, categoryName: null }] }),
    );
  });

  it('removing the chip brings the search back, and a new pick replaces the label and the auto-filled name', async () => {
    const onChange = jest.fn();
    const { getByTestId, findByTestId } = render(<Harness initial={draft()} onChange={onChange} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${OATS.id}`));

    fireEvent.press(getByTestId(`${P}-label-chip-${OATS.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${EGGS.id}`));

    expect(getByTestId(`${P}-name-input`).props.value).toBe('Eggs');
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ labels: [expect.objectContaining({ id: EGGS.id })] }));
  });

  it('picking a label does not overwrite a name the user typed', async () => {
    const { getByTestId, findByTestId } = render(<Harness initial={draft({ name: 'Breakfast' })} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${OATS.id}`));
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Breakfast');
  });

  it('Attune chip shows the body area with the state', async () => {
    const { getByTestId, findByTestId } = render(<Harness initial={draft()} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${PHYSICAL.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${CRAMPING.id}`));
    expect(getByTestId(`${P}-label-chip-${CRAMPING.id}`).props.accessibilityLabel).toBe('Gut: Cramping');
  });

  it('changing type clears the label, amount and, where unsupported, the detail', async () => {
    const onChange = jest.fn();
    const { getByTestId, findByTestId } = render(<Harness initial={draft({ name: 'Walk' })} onChange={onChange} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${ACTIVITY.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${WALK.id}`));
    fireEvent.changeText(getByTestId(`${P}-prescribed-detail`), '20 minutes');

    fireEvent.press(getByTestId(`${P}-entry-type-${HYDRATION.id}`));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        entryTypeId: HYDRATION.id,
        entryTypeName: 'Hydration',
        labels: [],
        amount: '16',
        prescribedDetail: '',
        prefillTouched: true,
      }),
    );
  });

  it('switching between detail types keeps the detail', () => {
    const onChange = jest.fn();
    const { getByTestId } = render(<Harness initial={draft()} onChange={onChange} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    fireEvent.changeText(getByTestId(`${P}-prescribed-detail`), 'One bowl');
    fireEvent.press(getByTestId(`${P}-entry-type-${ACTIVITY.id}`));
    expect(getByTestId(`${P}-prescribed-detail`).props.value).toBe('One bowl');
  });

  it('a legacy item with a detail on a non-detail type still shows the detail field', () => {
    const { getByTestId } = render(
      <Harness
        initial={draft({ name: 'Water', entryTypeId: HYDRATION.id, entryTypeName: 'Hydration', prescribedDetail: 'Big glass' })}
      />,
    );
    expect(getByTestId(`${P}-prescribed-detail`).props.value).toBe('Big glass');
  });

  it('shows a hint only when a newly typed item is missing its label or amount', async () => {
    const { getByTestId, queryByText, findByTestId } = render(<Harness initial={draft({ name: 'Oats' })} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    expect(queryByText('Choose what this logs.')).toBeTruthy();
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${OATS.id}`));
    expect(queryByText('Choose what this logs.')).toBeNull();

    fireEvent.press(getByTestId(`${P}-entry-type-${HYDRATION.id}`));
    fireEvent.changeText(getByTestId(`${P}-amount-input`), '');
    expect(queryByText('Add an amount.')).toBeTruthy();
  });

  it('shows no hint on an untouched legacy item without a label', async () => {
    const { queryByText, getByTestId } = render(
      <Harness initial={draft({ name: 'Breakfast', entryTypeId: FOOD.id, entryTypeName: 'Food' })} />,
    );
    await waitFor(() => expect(getByTestId(`${P}-label-search`)).toBeTruthy());
    expect(queryByText('Choose what this logs.')).toBeNull();
  });

  it('removing the label from a saved item requires a new one', () => {
    const onChange = jest.fn();
    const { getByTestId, queryByText } = render(
      <Harness
        initial={draft({ name: 'Oats', entryTypeId: FOOD.id, entryTypeName: 'Food', labels: [{ id: OATS.id, name: OATS.name, parentName: null, categoryName: null }], autoName: 'Oats' })}
        onChange={onChange}
      />,
    );
    fireEvent.press(getByTestId(`${P}-label-chip-${OATS.id}`));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ labels: [], prefillTouched: true }));
    expect(queryByText('Choose what this logs.')).toBeTruthy();
  });

  it('clearing the amount on a saved Replenish item requires a new one', () => {
    const { getByTestId, queryByText } = render(
      <Harness initial={draft({ name: 'Water', entryTypeId: HYDRATION.id, entryTypeName: 'Hydration', amount: '16' })} />,
    );
    fireEvent.changeText(getByTestId(`${P}-amount-input`), '');
    expect(queryByText('Add an amount.')).toBeTruthy();
  });

  it('a deselected legacy Slumber type stays on screen so it can be picked again', () => {
    const { getByTestId } = render(
      <Harness initial={draft({ name: 'Sleep', entryTypeId: SLEEP.id, entryTypeName: 'Sleep' })} />,
    );
    fireEvent.press(getByTestId(`${P}-entry-type-${SLEEP.id}`));
    expect(getByTestId(`${P}-entry-type-${SLEEP.id}`)).toBeTruthy();
    fireEvent.press(getByTestId(`${P}-entry-type-${SLEEP.id}`));
    expect(getByTestId(`${P}-entry-type-${SLEEP.id}`).props.accessibilityState).toEqual({ selected: true });
  });

  it('a Replenish item auto-named Water is renamed by a label picked after switching type', async () => {
    const { getByTestId, findByTestId } = render(<Harness initial={draft()} />);
    fireEvent.press(getByTestId(`${P}-entry-type-${HYDRATION.id}`));
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Water');
    fireEvent.press(getByTestId(`${P}-entry-type-${FOOD.id}`));
    fireEvent.press(await findByTestId(`${P}-label-suggestion-${OATS.id}`));
    expect(getByTestId(`${P}-name-input`).props.value).toBe('Oats');
  });
});
