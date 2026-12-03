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
import { nowLocalIso } from '@/lib/utils/timestamp';
import { colorForActivityLabel } from '@/constants/chipColors';
import { logScreenStyles } from '@/constants/sharedStyles';
import type { Label } from '@/lib/db/query-types';

export default function LogActivityScreen() {
  const { entryTypes } = useEntryTypes();
  const [chips, setChips] = useState<Label[]>([]);

  const activityEntryType = entryTypes.find((t) => t.name === 'Activity');

  const selectedIds = useMemo(() => new Set(chips.map((c) => c.id)), [chips]);

  function handleSelect(label: Label) {
    setChips((prev) => [...prev, label]);
  }

  function handleRemove(labelId: number | 'energy') {
    if (labelId === 'energy') return;
    setChips((prev) => prev.filter((c) => c.id !== labelId));
  }

  const chipTrayItems = useMemo(
    () => chips.map((c) => ({ id: c.id, label: c.name, color: colorForActivityLabel(c) })),
    [chips],
  );

  async function handleSave(extras: { notes?: string; focusId?: number }) {
    if (!activityEntryType || chips.length === 0) return;
    const db = await getTypedDb();
    await saveEntry(db, {
      entryTypeId: activityEntryType.id,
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
            {activityEntryType?.prompt ?? activityEntryType?.name}
          </Text>

          <LabelSearchPicker
            entryTypeId={activityEntryType?.id}
            fetchLabels={getLabels}
            excludeIds={selectedIds}
            onSelect={handleSelect}
            onAddCustom={handleSelect}
            placeholder="Search activities"
            autoFocus
            suggestionColor={colorForActivityLabel}
            testIDPrefix="activity"
          />

          {/* Selected chip tray */}
          {chips.length > 0 && (
            <ChipTray
              chips={chipTrayItems}
              onRemove={handleRemove}
              testID="activity"
            />
          )}

          <LogFormShell
            canSubmit={chips.length > 0}
            onSave={handleSave}
            saveButtonTestID="activity-save-button"
            notesTestID="activity-notes-input"
            errorTestID="activity-save-error"
            confirmationTestID="activity-save-confirmation"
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
});
