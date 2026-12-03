import React from 'react';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';
import type { Label } from '@/lib/db/query-types';
import * as queries from '@/lib/db/queries';

jest.mock('@/lib/db/queries', () => ({
  createLabel: jest.fn(),
}));

jest.mock('@/lib/db/database', () => ({
  getDb: jest.fn().mockResolvedValue({}),
}));

// eslint-disable-next-line import/first
import { LabelSearchPicker } from '../LabelSearchPicker';

function makeLabel(id: number, name: string): Label {
  return {
    id,
    entryTypeId: 3,
    name,
    parentId: null,
    categoryId: null,
    categoryName: null,
    sortOrder: id,
  };
}

const OATS = makeLabel(1, 'Oats');
const EGGS = makeLabel(2, 'Eggs');

describe('LabelSearchPicker', () => {
  const mockCreateLabel = jest.mocked(queries.createLabel);
  const fetchLabels = jest.fn();
  const onSelect = jest.fn();
  const onAddCustom = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    fetchLabels.mockResolvedValue([OATS, EGGS]);
    mockCreateLabel.mockResolvedValue(makeLabel(99, 'Toast'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function renderPicker(excludeIds: ReadonlySet<number> = new Set()) {
    return render(
      <LabelSearchPicker
        entryTypeId={3}
        fetchLabels={fetchLabels}
        excludeIds={excludeIds}
        onSelect={onSelect}
        onAddCustom={onAddCustom}
        placeholder="Search foods"
        autoFocus={false}
        testIDPrefix="food"
      />,
    );
  }

  it('fetches suggestions after the debounce with the entry type and a limit of five', async () => {
    const { findByTestId } = renderPicker();
    expect(fetchLabels).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(200); });
    expect(await findByTestId('food-suggestion-1')).toBeTruthy();
    expect(fetchLabels).toHaveBeenCalledWith(expect.anything(), 3, { limit: 5 });
  });

  it('passes the search text to the fetch', async () => {
    const { getByTestId } = renderPicker();
    fireEvent.changeText(getByTestId('food-search'), 'oa');
    act(() => { jest.advanceTimersByTime(200); });
    await waitFor(() =>
      expect(fetchLabels).toHaveBeenLastCalledWith(expect.anything(), 3, { search: 'oa', limit: 5 }),
    );
  });

  it('does not fetch without an entry type', () => {
    render(
      <LabelSearchPicker
        entryTypeId={undefined}
        fetchLabels={fetchLabels}
        excludeIds={new Set()}
        onSelect={onSelect}
        onAddCustom={onAddCustom}
        placeholder="Search foods"
        testIDPrefix="food"
      />,
    );
    act(() => { jest.advanceTimersByTime(200); });
    expect(fetchLabels).not.toHaveBeenCalled();
  });

  it('hides excluded labels from the suggestions', async () => {
    const { findByTestId, queryByTestId } = renderPicker(new Set([1]));
    act(() => { jest.advanceTimersByTime(200); });
    expect(await findByTestId('food-suggestion-2')).toBeTruthy();
    expect(queryByTestId('food-suggestion-1')).toBeNull();
  });

  it('selecting a suggestion calls onSelect and clears the search', async () => {
    const { getByTestId, findByTestId } = renderPicker();
    fireEvent.changeText(getByTestId('food-search'), 'Oa');
    act(() => { jest.advanceTimersByTime(200); });
    fireEvent.press(await findByTestId('food-suggestion-1'));
    expect(onSelect).toHaveBeenCalledWith(OATS);
    expect(getByTestId('food-search').props.value).toBe('');
  });

  it('offers + Add only when the search matches nothing', async () => {
    const { getByTestId, queryByTestId, findByTestId } = renderPicker();
    act(() => { jest.advanceTimersByTime(200); });
    await findByTestId('food-suggestion-1');
    expect(queryByTestId('food-add-custom')).toBeNull();

    fetchLabels.mockResolvedValue([]);
    fireEvent.changeText(getByTestId('food-search'), 'Toast');
    act(() => { jest.advanceTimersByTime(200); });
    expect(await findByTestId('food-add-custom')).toBeTruthy();
  });

  it('+ Add creates the label, passes it to onAddCustom and clears the search', async () => {
    fetchLabels.mockResolvedValue([]);
    const { getByTestId, findByTestId } = renderPicker();
    fireEvent.changeText(getByTestId('food-search'), '  Toast ');
    act(() => { jest.advanceTimersByTime(200); });
    fireEvent.press(await findByTestId('food-add-custom'));
    await waitFor(() => expect(onAddCustom).toHaveBeenCalledWith(makeLabel(99, 'Toast')));
    expect(mockCreateLabel).toHaveBeenCalledWith(expect.anything(), 3, 'Toast');
    expect(onSelect).not.toHaveBeenCalled();
    expect(getByTestId('food-search').props.value).toBe('');
  });
});
