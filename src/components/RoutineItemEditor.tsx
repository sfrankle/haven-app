import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, lineHeight, spacing, typeScale } from '@/constants/theme';
import { routineStyles } from '@/constants/sharedStyles';
import {
  colorForActivityLabel,
  colorForFoodLabel,
  colorForPhysicalLabel,
} from '@/constants/chipColors';
import { ChipTray } from './ChipTray';
import { LabelSearchPicker } from './LabelSearchPicker';
import { NumericInput } from './NumericInput';
import { getLabels, getPhysicalStateLabels } from '@/lib/db/queries';
import { formatChipLabel } from '@/lib/utils/physicalChipLabel';
import {
  isOfferedItemType,
  routineItemKind,
  supportsDetail,
} from '@/lib/utils/routine-items';
import { needsPrefill, type DraftRoutineItem } from '@/hooks/useRoutineForm';
import type { EntryType, Label, RoutineItemLabel } from '@/lib/db/query-types';

/** Same default as the Replenish log screen. */
const DEFAULT_AMOUNT = '16';
/** Same unit as the Replenish log screen; there is no unit preference yet. */
const AMOUNT_UNIT = 'oz';
const NO_EXCLUSIONS: ReadonlySet<number> = new Set();

const SEARCH_PLACEHOLDERS: Record<string, string> = {
  Food: 'Search foods',
  Activity: 'Search activities',
  Physical: 'Search sensations',
};

interface Props {
  index: number;
  item: DraftRoutineItem;
  entryTypes: EntryType[];
  totalItems: number;
  testIDPrefix: string;
  onUpdate: (patch: Partial<DraftRoutineItem>) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

function toRoutineItemLabel(label: Label): RoutineItemLabel {
  return {
    id: label.id,
    name: label.name,
    parentName: label.parentName ?? null,
    categoryName: label.categoryName,
  };
}

function chipFor(entryTypeName: string | null, label: RoutineItemLabel) {
  if (entryTypeName === 'Physical') {
    return {
      id: label.id,
      label: formatChipLabel({
        kind: 'state',
        id: label.id,
        labelName: label.name,
        parentName: label.parentName,
        severity: null,
      }),
      color: colorForPhysicalLabel(),
    };
  }
  const color = entryTypeName === 'Activity' ? colorForActivityLabel(label) : colorForFoodLabel(label);
  return { id: label.id, label: label.name, color };
}

/**
 * Edits one Routine item, which is a pre-filled log entry for its type.
 * After a type is chosen it shows that type's own input, built from the same
 * components as the type's log screen: an amount for Replenish, one label for
 * Nourish and Journey, one sensation for Attune (no energy or severity, which
 * are readings of the day and would be invented if pre-filled).
 */
export function RoutineItemEditor({
  index,
  item,
  entryTypes,
  totalItems,
  testIDPrefix,
  onUpdate,
  onRemove,
  onMoveUp,
  onMoveDown,
}: Props) {
  const kind = routineItemKind(item.entryTypeName);
  const visibleTypes = entryTypes.filter(
    (et) => isOfferedItemType(et.name) || et.id === item.entryTypeId,
  );
  const showDetail = supportsDetail(item.entryTypeName) || item.prescribedDetail.trim() !== '';
  const showHint = needsPrefill(item);

  function handleTypePress(et: EntryType) {
    if (item.entryTypeId === et.id) {
      onUpdate({
        entryTypeId: null,
        entryTypeName: null,
        labels: [],
        amount: '',
        prescribedDetail: '',
        typeTouched: true,
      });
      return;
    }
    const nextKind = routineItemKind(et.name);
    const patch: Partial<DraftRoutineItem> = {
      entryTypeId: et.id,
      entryTypeName: et.name,
      labels: [],
      amount: nextKind === 'amount' ? DEFAULT_AMOUNT : '',
      prescribedDetail: supportsDetail(et.name) ? item.prescribedDetail : '',
      typeTouched: true,
    };
    if (nextKind === 'amount' && item.name.trim() === '') {
      patch.name = 'Water';
    }
    onUpdate(patch);
  }

  function handleLabel(label: Label) {
    const picked = toRoutineItemLabel(label);
    // Fill the name from the label until the user has typed their own.
    const autoFilled = item.name.trim() === '' || item.name === item.autoName;
    onUpdate({
      labels: [picked],
      ...(autoFilled ? { name: picked.name, autoName: picked.name } : {}),
    });
  }

  function renderTypeInput() {
    if (item.entryTypeId === null) return null;
    if (kind === 'amount') {
      return (
        <NumericInput
          value={item.amount}
          onChangeText={(text) => onUpdate({ amount: text })}
          unit={AMOUNT_UNIT}
          testID={`${testIDPrefix}-amount-input`}
        />
      );
    }
    if (kind !== 'label' && kind !== 'state') return null;

    if (item.labels.length > 0) {
      return (
        <ChipTray
          chips={item.labels.map((l) => chipFor(item.entryTypeName, l))}
          onRemove={() => onUpdate({ labels: [] })}
          testID={`${testIDPrefix}-label`}
        />
      );
    }

    const placeholder = SEARCH_PLACEHOLDERS[item.entryTypeName ?? ''] ?? 'Search';
    return kind === 'state' ? (
      <LabelSearchPicker
        key={item.entryTypeId}
        entryTypeId={item.entryTypeId}
        fetchLabels={getPhysicalStateLabels}
        excludeIds={NO_EXCLUSIONS}
        onSelect={handleLabel}
        onAddCustom={handleLabel}
        placeholder={placeholder}
        autoFocus={false}
        testIDPrefix={`${testIDPrefix}-label`}
      />
    ) : (
      <LabelSearchPicker
        key={item.entryTypeId}
        entryTypeId={item.entryTypeId}
        fetchLabels={getLabels}
        excludeIds={NO_EXCLUSIONS}
        onSelect={handleLabel}
        onAddCustom={handleLabel}
        placeholder={placeholder}
        autoFocus={false}
        suggestionColor={item.entryTypeName === 'Activity' ? colorForActivityLabel : undefined}
        testIDPrefix={`${testIDPrefix}-label`}
      />
    );
  }

  return (
    <View style={routineStyles.itemCard}>
      <TextInput
        style={styles.itemNameInput}
        value={item.name}
        onChangeText={(text) => onUpdate({ name: text })}
        placeholder="Item name"
        placeholderTextColor={colors.chrome}
        testID={`${testIDPrefix}-name-input`}
        returnKeyType="done"
      />

      <View style={routineStyles.entryTypeRow}>
        {visibleTypes.map((et) => {
          const selected = item.entryTypeId === et.id;
          return (
            <Pressable
              key={et.id}
              style={[routineStyles.blockChip, selected && routineStyles.blockChipSelected]}
              onPress={() => handleTypePress(et)}
              testID={`${testIDPrefix}-entry-type-${et.id}`}
              accessibilityState={{ selected }}
            >
              <Text style={[routineStyles.blockChipText, selected && routineStyles.blockChipTextSelected]}>
                {et.title}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {item.entryTypeId !== null && (
        <View style={styles.typeInput}>
          {renderTypeInput()}
          {showHint && (
            <Text style={styles.hint} testID={`${testIDPrefix}-hint`}>
              {kind === 'amount' ? 'Add an amount.' : 'Choose what this logs.'}
            </Text>
          )}
        </View>
      )}

      {showDetail && (
        <TextInput
          style={routineStyles.detailInput}
          value={item.prescribedDetail}
          onChangeText={(text) => onUpdate({ prescribedDetail: text })}
          placeholder="What to do or take (optional)"
          placeholderTextColor={colors.chrome}
          testID={`${testIDPrefix}-prescribed-detail`}
          returnKeyType="done"
        />
      )}

      <TextInput
        style={routineStyles.detailInput}
        value={item.instructionNote}
        onChangeText={(text) => onUpdate({ instructionNote: text })}
        placeholder="Instruction note (optional)"
        placeholderTextColor={colors.chrome}
        testID={`${testIDPrefix}-instruction-note`}
        returnKeyType="done"
      />

      <View style={styles.itemControls}>
        {index > 0 && (
          <Pressable
            style={styles.controlButton}
            onPress={onMoveUp}
            testID={`${testIDPrefix}-up-button`}
            accessibilityLabel="Move item up"
          >
            <Text style={styles.controlButtonText}>↑</Text>
          </Pressable>
        )}
        {index < totalItems - 1 && (
          <Pressable
            style={styles.controlButton}
            onPress={onMoveDown}
            testID={`${testIDPrefix}-down-button`}
            accessibilityLabel="Move item down"
          >
            <Text style={styles.controlButtonText}>↓</Text>
          </Pressable>
        )}
        <Pressable
          style={[styles.controlButton, styles.removeButton]}
          onPress={onRemove}
          testID={`${testIDPrefix}-remove-button`}
          accessibilityLabel="Remove item"
        >
          <Text style={styles.controlButtonText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  itemNameInput: {
    fontFamily: typeScale.bodyLarge.family,
    fontSize: typeScale.bodyLarge.size,
    lineHeight: lineHeight(typeScale.bodyLarge),
    color: colors.ink,
    borderBottomWidth: 1,
    borderBottomColor: colors.chrome,
    paddingVertical: 6,
    marginBottom: spacing.elementGap,
  },
  typeInput: {
    marginBottom: spacing.elementGap,
  },
  hint: {
    fontFamily: typeScale.bodyMedium.family,
    fontSize: typeScale.bodyMedium.size,
    lineHeight: lineHeight(typeScale.bodyMedium),
    color: colors.chrome,
    marginTop: spacing.micro,
  },
  itemControls: {
    flexDirection: 'row',
    gap: spacing.elementGap,
    marginTop: 4,
  },
  controlButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.chrome,
  },
  removeButton: {
    marginLeft: 'auto',
    borderColor: colors.chrome,
  },
  controlButtonText: {
    fontFamily: typeScale.bodyMedium.family,
    fontSize: typeScale.bodyMedium.size,
    lineHeight: lineHeight(typeScale.bodyMedium),
    color: colors.ink,
  },
});
