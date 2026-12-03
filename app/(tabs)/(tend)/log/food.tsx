import React, { useState, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Screen, ChipTray, LogFormShell, LabelSearchPicker } from '@/components';
import { useEntryTypes } from '@/hooks';
import { getLabels, saveEntry } from '@/lib/db/queries';
import { getTypedDb } from '@/lib/db/typed-db';
import { nowLocalIso, getMealContext } from '@/lib/utils/timestamp';
import { colors, lineHeight, spacing, typeScale } from '@/constants/theme';
import { colorForFoodLabel } from '@/constants/chipColors';
import { logScreenStyles } from '@/constants/sharedStyles';
import type { Label } from '@/lib/db/query-types';

export default function LogFoodScreen() {
  const { entryTypes } = useEntryTypes();
  const [chips, setChips] = useState<Label[]>([]);

  const foodEntryType = entryTypes.find((t) => t.name === 'Food');
  const mealContext = useMemo(() => getMealContext(nowLocalIso()), []);

  const selectedIds = useMemo(() => new Set(chips.map((c) => c.id)), [chips]);

  function handleSelect(label: Label) {
    setChips((prev) => [...prev, label]);
  }

  function handleRemove(labelId: number | 'energy') {
    if (labelId === 'energy') return;
    setChips((prev) => prev.filter((c) => c.id !== labelId));
  }

  const chipTrayItems = useMemo(
    () => chips.map((c) => ({ id: c.id, label: c.name, color: colorForFoodLabel(c) })),
    [chips],
  );

  async function handleSave(extras: { notes?: string; focusId?: number }) {
    if (!foodEntryType || chips.length === 0) return;
    const db = await getTypedDb();
    await saveEntry(db, {
      entryTypeId: foodEntryType.id,
      timestamp: nowLocalIso(),
      labelIds: chips.map((c) => c.id),
      notes: extras.notes,
      focusId: extras.focusId,
    });
  }

  return (
    <Screen showBack>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={logScreenStyles.screenContent}>
          <Text style={logScreenStyles.prompt}>
            {foodEntryType?.prompt ?? foodEntryType?.name}
          </Text>

          <Text style={styles.mealContext}>{mealContext}</Text>

          <LabelSearchPicker
            entryTypeId={foodEntryType?.id}
            fetchLabels={getLabels}
            excludeIds={selectedIds}
            onSelect={handleSelect}
            onAddCustom={handleSelect}
            placeholder="Search foods"
            autoFocus
            testIDPrefix="food"
          />

          {/* Selected chip tray */}
          {chips.length > 0 && (
            <ChipTray
              chips={chipTrayItems}
              onRemove={handleRemove}
              testID="food"
            />
          )}

          <LogFormShell
            canSubmit={chips.length > 0}
            onSave={handleSave}
            saveButtonTestID="food-save-button"
            notesTestID="food-notes-input"
            errorTestID="food-save-error"
            confirmationTestID="food-save-confirmation"
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardAvoid: {
    flex: 1,
  },
  mealContext: {
    fontFamily: typeScale.bodyLarge.family,
    fontSize: typeScale.bodyLarge.size,
    lineHeight: lineHeight(typeScale.bodyLarge),
    color: colors.chrome,
    marginBottom: spacing.elementGap,
  },
});
