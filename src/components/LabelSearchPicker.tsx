import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SearchBar } from './SearchBar';
import { createLabel } from '@/lib/db/queries';
import type { Db } from '@/lib/db/queries';
import { getTypedDb } from '@/lib/db/typed-db';
import { colors, lineHeight, spacing, typeScale } from '@/constants/theme';
import type { Label } from '@/lib/db/query-types';

const SUGGESTION_LIMIT = 5;
const SEARCH_DEBOUNCE_MS = 150;

interface LabelSearchPickerProps<L extends Label> {
  entryTypeId: number | undefined;
  fetchLabels: (
    db: Db,
    entryTypeId: number,
    options: { search?: string; limit?: number },
  ) => Promise<L[]>;
  /** Already-selected labels, filtered out of the suggestions. */
  excludeIds?: ReadonlySet<number>;
  /** Called when a suggestion is tapped. */
  onSelect: (label: L) => void;
  /**
   * Called with the label created from `+ Add "<text>"`.
   * Separate from onSelect because a freshly created label lacks query-specific
   * fields (e.g. a physical state's parentName), and callers treat it differently.
   */
  onAddCustom: (label: Label) => void;
  placeholder: string;
  autoFocus?: boolean;
  /** Background colour per suggestion chip; omitted means the plain surface colour. */
  suggestionColor?: (label: L) => string | undefined;
  /** Yields `${p}-search`, `${p}-suggestion-${id}` and `${p}-add-custom`. */
  testIDPrefix: string;
}

/**
 * Search box, 3–5 suggestion chips, and a `+ Add "<text>"` row for a single
 * entry type's labels. Shared by the Nourish, Journey and Attune log screens
 * and the Routine item editor so label picking looks and behaves the same
 * everywhere.
 */
export function LabelSearchPicker<L extends Label>({
  entryTypeId,
  fetchLabels,
  excludeIds,
  onSelect,
  onAddCustom,
  placeholder,
  autoFocus = true,
  suggestionColor,
  testIDPrefix,
}: LabelSearchPickerProps<L>) {
  const [search, setSearch] = useState('');
  const [rawSuggestions, setRawSuggestions] = useState<L[]>([]);

  const fetchSuggestions = useCallback(async () => {
    if (entryTypeId === undefined) return;
    const db = await getTypedDb();
    const options = search.length > 0
      ? { search, limit: SUGGESTION_LIMIT }
      : { limit: SUGGESTION_LIMIT };
    const labels = await fetchLabels(db, entryTypeId, options);
    setRawSuggestions(labels);
  }, [entryTypeId, fetchLabels, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchSuggestions();
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [fetchSuggestions]);

  const suggestions = useMemo(
    () => rawSuggestions.filter((l) => !excludeIds?.has(l.id)),
    [rawSuggestions, excludeIds],
  );

  const showAddCustom = search.trim().length > 0 && suggestions.length === 0;

  function handleSelect(label: L) {
    onSelect(label);
    setSearch('');
  }

  async function handleAddCustom() {
    if (entryTypeId === undefined || search.trim() === '') return;
    const db = await getTypedDb();
    const label = await createLabel(db, entryTypeId, search.trim());
    onAddCustom(label);
    setSearch('');
  }

  return (
    <>
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder={placeholder}
        autoFocus={autoFocus}
        testID={`${testIDPrefix}-search`}
      />

      {/* Suggestions — 3–5 tappable chips, not a full list */}
      {(suggestions.length > 0 || showAddCustom) && (
        <View style={styles.suggestionsContainer}>
          {suggestions.map((label) => {
            const background = suggestionColor?.(label);
            return (
              <Pressable
                key={label.id}
                style={[styles.suggestionChip, background !== undefined && { backgroundColor: background }]}
                onPress={() => handleSelect(label)}
                testID={`${testIDPrefix}-suggestion-${label.id}`}
              >
                <Text style={styles.suggestionChipText}>{label.name}</Text>
              </Pressable>
            );
          })}

          {showAddCustom && (
            <Pressable
              style={styles.suggestionChip}
              onPress={() => { void handleAddCustom(); }}
              testID={`${testIDPrefix}-add-custom`}
            >
              <Text style={styles.addCustomText}>+ Add "{search.trim()}"</Text>
            </Pressable>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  suggestionsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.elementGap,
    marginTop: spacing.elementGap,
  },
  suggestionChip: {
    paddingHorizontal: spacing.elementGap,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.chrome,
    backgroundColor: colors.surface,
  },
  suggestionChipText: {
    fontFamily: typeScale.bodyLarge.family,
    fontSize: typeScale.bodyLarge.size,
    lineHeight: lineHeight(typeScale.bodyLarge),
    color: colors.ink,
  },
  addCustomText: {
    fontFamily: typeScale.bodyLarge.family,
    fontSize: typeScale.bodyLarge.size,
    lineHeight: lineHeight(typeScale.bodyLarge),
    color: colors.glow,
  },
});
