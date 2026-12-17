import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { colors } from './theme';
import { OUTCOMES, type Outcome, type VisitDraft } from './types';

type Props = {
  draft: VisitDraft;
  onDraftChange: (draft: VisitDraft) => void;
  /** Must reject if the visit could not be stored, so the form can stay open. */
  onSave: (visit: { shopName: string; outcome: Outcome; note: string }) => Promise<void>;
  onBack: () => void;
};

export function LogVisitScreen({ draft, onDraftChange, onSave, onBack }: Props) {
  const [error, setError] = useState('');
  const saving = useRef(false); // a ref, so a fast double tap can't save twice

  async function save() {
    const { shopName, outcome, note } = draft;
    if (!shopName.trim()) return setError('Enter the shop name.');
    if (!outcome) return setError('Choose an outcome.');
    if (saving.current) return;
    saving.current = true;
    try {
      await onSave({ shopName, outcome, note });
    } catch {
      setError('Could not save on this phone. Nothing you typed is gone. Free up some space and try again.');
    } finally {
      saving.current = false;
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>‹ Today’s visits</Text>
        </Pressable>
        <Text style={styles.title} accessibilityRole="header">
          Log a visit
        </Text>

        <Text style={styles.label}>Shop name</Text>
        <TextInput
          style={styles.input}
          value={draft.shopName}
          onChangeText={(shopName) => onDraftChange({ ...draft, shopName })}
          accessibilityLabel="Shop name"
          autoCapitalize="words"
        />

        <Text style={styles.label}>Outcome</Text>
        <View style={styles.outcomes} accessibilityRole="radiogroup">
          {OUTCOMES.map((outcome) => {
            const selected = draft.outcome === outcome;
            return (
              <Pressable
                key={outcome}
                onPress={() => onDraftChange({ ...draft, outcome })}
                style={[styles.outcome, selected && styles.outcomeSelected]}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
              >
                <Text style={[styles.outcomeText, selected && styles.outcomeTextSelected]}>
                  {outcome}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Note (optional)</Text>
        <TextInput
          style={[styles.input, styles.note]}
          value={draft.note}
          onChangeText={(note) => onDraftChange({ ...draft, note })}
          accessibilityLabel="Note"
          multiline
        />

        {error !== '' && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        <Pressable
          onPress={save}
          style={({ pressed }) => [styles.save, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.saveText}>Save visit</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingBottom: 32 },
  back: { minHeight: 48, justifyContent: 'center', alignSelf: 'flex-start' },
  backText: { fontSize: 16, fontWeight: '600', color: colors.primary },
  title: { fontSize: 30, fontWeight: '700', color: colors.ink },
  label: { fontSize: 16, fontWeight: '600', color: colors.ink, marginTop: 24, marginBottom: 8 },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#7C8B97',
    borderRadius: 10,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    fontSize: 18,
    color: colors.ink,
  },
  note: { minHeight: 110, paddingTop: 12, textAlignVertical: 'top' },
  outcomes: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  outcome: {
    flexBasis: '45%',
    flexGrow: 1,
    minHeight: 52,
    borderWidth: 1,
    borderColor: '#7C8B97',
    borderRadius: 10,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outcomeSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  outcomeText: { fontSize: 16, fontWeight: '600', color: colors.ink },
  outcomeTextSelected: { color: colors.onPrimary },
  error: { fontSize: 16, fontWeight: '600', color: colors.error, marginTop: 20 },
  save: {
    minHeight: 56,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  pressed: { opacity: 0.8 },
  saveText: { fontSize: 18, fontWeight: '700', color: colors.onPrimary },
});
