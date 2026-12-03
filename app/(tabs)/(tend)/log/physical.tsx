import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Screen,
  ChipTray,
  LabelSearchPicker,
  LogFormShell,
  EnergySlider,
  SeverityRow,
} from '@/components';
import { useEntryTypes } from '@/hooks';
import {
  getPhysicalStateLabels,
  getPhysicalParentLabels,
  saveEntryBatch,
} from '@/lib/db/queries';
import { getTypedDb } from '@/lib/db/typed-db';
import { nowLocalIso } from '@/lib/utils/timestamp';
import { formatChipLabel } from '@/lib/utils/physicalChipLabel';
import type { EnergyChip, StateChip, PhysicalChip } from '@/lib/utils/physicalChipLabel';
import { colors, lineHeight, spacing, typeScale } from '@/constants/theme';
import { colorForPhysicalLabel } from '@/constants/chipColors';
import { logScreenStyles } from '@/constants/sharedStyles';
import type { Label, PhysicalStateLabel } from '@/lib/db/query-types';

// ─── Helpers ───────────────────────────────────────────────────────────────

const SEVERITY_AUTO_DISMISS_MS = 2000;

// ─── Screen ────────────────────────────────────────────────────────────────

export default function LogPhysicalScreen() {
  const { entryTypes } = useEntryTypes();
  const [chips, setChips] = useState<PhysicalChip[]>([]);
  const [activeSeverityChipId, setActiveSeverityChipId] = useState<number | null>(null);
  const severityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const energyLabelIdRef = useRef<number | null>(null);

  const physicalEntryType = entryTypes.find((t) => t.name === 'Physical');

  // ── Cache Energy label ID ──────────────────────────────────────────────

  useEffect(() => {
    if (!physicalEntryType || energyLabelIdRef.current !== null) return;
    const entryTypeId = physicalEntryType.id;
    void (async () => {
      const db = await getTypedDb();
      const parentLabels = await getPhysicalParentLabels(db, entryTypeId);
      const energyLabel = parentLabels.find((l) => l.name.toLowerCase() === 'energy');
      energyLabelIdRef.current = energyLabel?.id ?? null;
    })();
  }, [physicalEntryType]);

  // ── Derived ────────────────────────────────────────────────────────────

  const selectedStateIds = useMemo(
    () => new Set(chips.filter((c) => c.kind === 'state').map((c) => c.id as number)),
    [chips]
  );

  const hasEnergyChip = useMemo(() => chips.some((c) => c.kind === 'energy'), [chips]);
  const canSubmit = chips.length > 0;

  // ── Handlers ───────────────────────────────────────────────────────────

  function handleEnergyChange(value: number) {
    setChips((prev) => {
      const withoutEnergy = prev.filter((c) => c.kind !== 'energy');
      const energyChip: EnergyChip = { kind: 'energy', id: 'energy', value };
      return [energyChip, ...withoutEnergy];
    });
  }

  function handleSelectState(label: PhysicalStateLabel) {
    const chip: StateChip = {
      kind: 'state',
      id: label.id,
      labelName: label.name,
      parentName: label.parentName,
      severity: null,
    };
    setChips((prev) => [...prev, chip]);
    openSeverityRow(label.id);
  }

  function handleRemoveChip(chipId: 'energy' | number) {
    if (chipId === 'energy') {
      setChips((prev) => prev.filter((c) => c.kind !== 'energy'));
    } else {
      setChips((prev) => prev.filter((c) => !(c.kind === 'state' && c.id === chipId)));
    }
    if (activeSeverityChipId === chipId) {
      setActiveSeverityChipId(null);
    }
  }

  const openSeverityRow = useCallback((chipId: number) => {
    if (severityTimerRef.current) clearTimeout(severityTimerRef.current);
    setActiveSeverityChipId(chipId);
    severityTimerRef.current = setTimeout(() => {
      setActiveSeverityChipId(null);
    }, SEVERITY_AUTO_DISMISS_MS);
  }, []);

  const chipTrayItems = useMemo(
    () => chips.map((chip) =>
      chip.kind === 'energy'
        ? { id: 'energy' as const, label: formatChipLabel(chip), color: colorForPhysicalLabel() }
        : { id: chip.id, label: formatChipLabel(chip), color: colorForPhysicalLabel(), onOpenSeverity: () => openSeverityRow(chip.id) }
    ),
    [chips, openSeverityRow],
  );

  function handleSeverityChange(severity: number) {
    if (activeSeverityChipId === null) return;
    const id = activeSeverityChipId;
    setChips((prev) =>
      prev.map((c) => {
        if (c.kind !== 'state' || c.id !== id) return c;
        // tapping the already-selected value clears severity
        return { ...c, severity: c.severity === severity ? null : severity };
      })
    );
    if (severityTimerRef.current) clearTimeout(severityTimerRef.current);
    setActiveSeverityChipId(null);
  }

  function handleSeverityDismiss() {
    if (severityTimerRef.current) clearTimeout(severityTimerRef.current);
    setActiveSeverityChipId(null);
  }

  function handleAddCustom(label: Label) {
    const chip: StateChip = {
      kind: 'state',
      id: label.id,
      labelName: label.name,
      parentName: null,
      severity: null,
    };
    setChips((prev) => [...prev, chip]);
  }

  async function handleSave(extras: { notes?: string; focusId?: number }) {
    if (!physicalEntryType || chips.length === 0) return;
    const db = await getTypedDb();
    const ts = nowLocalIso();

    // One entry per chip, but all of them in a single transaction. Firing a
    // saveEntry per chip concurrently opened competing transactions on the
    // shared connection, and the second BEGIN threw — so logging two or more
    // sensations at once always failed.
    const inputs = chips.map((chip) =>
      chip.kind === 'energy'
        ? {
            entryTypeId: physicalEntryType.id,
            timestamp: ts,
            numericValue: chip.value,
            labelIds: energyLabelIdRef.current !== null ? [energyLabelIdRef.current] : [],
            notes: extras.notes,
            focusId: extras.focusId,
          }
        : {
            entryTypeId: physicalEntryType.id,
            timestamp: ts,
            numericValue: chip.severity ?? undefined,
            labelIds: [chip.id],
            notes: extras.notes,
            focusId: extras.focusId,
          }
    );

    await saveEntryBatch(db, inputs);
  }

  useEffect(() => {
    return () => {
      if (severityTimerRef.current) clearTimeout(severityTimerRef.current);
    };
  }, []);

  return (
    <Screen showBack>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={logScreenStyles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={logScreenStyles.prompt}>
            {physicalEntryType?.prompt ?? physicalEntryType?.name}
          </Text>

          {/* Energy section */}
          <View style={styles.energySection}>
            <Text style={styles.sectionHeader}>Reserves</Text>
            <EnergySlider
              value={hasEnergyChip
                ? (chips.find((c) => c.kind === 'energy') as EnergyChip | undefined)?.value ?? null
                : null}
              onChange={handleEnergyChange}
              testID="energy-slider"
            />
          </View>

          {/* Sensations section */}
          <Text style={styles.sectionHeader}>Sensations</Text>
          {/* No autofocus here, unlike Food and Activity. Physical can be
              submitted from Energy alone, so opening with the keyboard up would
              presume symptom intent and cover the slider. */}
          <LabelSearchPicker
            entryTypeId={physicalEntryType?.id}
            fetchLabels={getPhysicalStateLabels}
            excludeIds={selectedStateIds}
            onSelect={handleSelectState}
            onAddCustom={handleAddCustom}
            placeholder="Search sensations"
            autoFocus={false}
            testIDPrefix="physical"
          />

          {/* Severity row — appears when a chip's severity icon is tapped */}
          {activeSeverityChipId !== null && (
            <SeverityRow
              value={
                (chips.find(
                  (c) => c.kind === 'state' && c.id === activeSeverityChipId
                ) as StateChip | undefined)?.severity ?? null
              }
              onChange={handleSeverityChange}
              onDismiss={handleSeverityDismiss}
              testID="physical-severity-row"
            />
          )}

          {/* Chip tray */}
          {chips.length > 0 && (
            <ChipTray
              chips={chipTrayItems}
              onRemove={handleRemoveChip}
              testID="physical"
            />
          )}

          <LogFormShell
            canSubmit={canSubmit}
            onSave={handleSave}
            saveButtonTestID="physical-save-button"
            notesTestID="physical-notes-input"
            errorTestID="physical-save-error"
            confirmationTestID="physical-save-confirmation"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  keyboardAvoid: {
    flex: 1,
  },
  sectionHeader: {
    fontFamily: typeScale.titleMedium.family,
    fontSize: typeScale.titleMedium.size,
    lineHeight: lineHeight(typeScale.titleMedium),
    color: colors.ink,
    marginBottom: spacing.elementGap,
  },
  energySection: {
    marginBottom: spacing.sectionGap,
  },
});
