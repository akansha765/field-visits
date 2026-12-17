import { Pressable, SectionList, StyleSheet, Switch, Text, View } from 'react-native';
import { splitByDay } from './day';
import { colors } from './theme';
import type { Visit } from './types';
import type { VisitLogState } from './visitLog';

type Props = {
  state: VisitLogState;
  noSignal: boolean;
  onNoSignalChange: (value: boolean) => void;
  onRetry: () => void;
  onLogVisit: () => void;
};

export function TodayScreen({ state, noSignal, onNoSignalChange, onRetry, onLogVisit }: Props) {
  const now = Date.now();
  const { today, earlierWaiting } = splitByDay(state.visits, now);
  const waiting = state.visits.filter((v) => !v.synced).length;

  const sections = [
    ...(earlierWaiting.length
      ? [{ title: 'From earlier days, not synced yet', data: earlierWaiting }]
      : []),
    { title: '', data: today },
  ];

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Today’s visits
        </Text>
        <Text style={styles.date}>
          {new Date(now).toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
        <View style={styles.summary}>
          <Text style={styles.summaryText} accessibilityLiveRegion="polite">
            {summary(waiting, state)}
          </Text>
          {waiting > 0 && state.online && (
            <Pressable onPress={onRetry} style={styles.retry} accessibilityRole="button">
              <Text style={styles.retryText}>Sync now</Text>
            </Pressable>
          )}
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(visit) => visit.id}
        renderItem={({ item }) => (
          <VisitRow visit={item} sending={state.sendingId === item.id} now={now} />
        )}
        renderSectionHeader={({ section }) =>
          section.title ? <Text style={styles.sectionTitle}>{section.title}</Text> : null
        }
        renderSectionFooter={({ section }) =>
          section.data.length === 0 ? (
            <Text style={styles.empty}>No visits logged today. Your first one will show here.</Text>
          ) : null
        }
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
      />

      <View style={styles.footer}>
        <Pressable
          onPress={onLogVisit}
          style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.primaryButtonText}>Log a visit</Text>
        </Pressable>
        <View style={styles.testRow}>
          <Text style={styles.testLabel}>For testing: pretend there is no signal</Text>
          <Switch
            value={noSignal}
            onValueChange={onNoSignalChange}
            accessibilityLabel="Pretend there is no signal"
          />
        </View>
      </View>
    </View>
  );
}

function summary(waiting: number, state: VisitLogState): string {
  if (waiting === 0) return state.online ? 'Everything is synced' : 'No signal. You can keep logging.';
  const count = `${waiting} waiting to sync`;
  return state.online ? count : `No signal. ${count}, safe on this phone.`;
}

function VisitRow({ visit, sending, now }: { visit: Visit; sending: boolean; now: number }) {
  const at = new Date(visit.visitedAt);
  const sameDay = at.toDateString() === new Date(now).toDateString();
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const date = at.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  return (
    <View style={styles.row}>
      <View style={styles.rowTop}>
        <Text style={styles.shop}>{visit.shopName}</Text>
        <Text style={styles.time}>{sameDay ? time : `${date}, ${time}`}</Text>
      </View>
      <Text style={styles.outcome}>{visit.outcome}</Text>
      {visit.note !== '' && <Text style={styles.note}>{visit.note}</Text>}
      <Text style={[styles.badge, visit.synced ? styles.badgeSynced : styles.badgeWaiting]}>
        {syncLabel(visit, sending)}
      </Text>
    </View>
  );
}

function syncLabel(visit: Visit, sending: boolean): string {
  if (visit.synced) return '✓ Synced';
  if (sending) return 'Sending…';
  if (visit.failedAttempts === 0) return 'Waiting to sync';
  const tries = visit.failedAttempts === 1 ? '1 failed try' : `${visit.failedAttempts} failed tries`;
  return `Will retry (${tries})`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  title: { fontSize: 30, fontWeight: '700', color: colors.ink },
  date: { fontSize: 16, color: colors.muted, marginTop: 2 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginTop: 4,
    gap: 12,
  },
  summaryText: { flex: 1, fontSize: 16, fontWeight: '600', color: colors.ink },
  retry: { minHeight: 48, paddingHorizontal: 8, justifyContent: 'center' },
  retryText: { fontSize: 16, fontWeight: '700', color: colors.primary },
  list: { paddingHorizontal: 20, paddingBottom: 20 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.waiting, marginVertical: 8 },
  empty: { fontSize: 16, color: colors.muted, paddingVertical: 24 },
  row: { backgroundColor: colors.surface, borderRadius: 10, padding: 16, marginBottom: 10 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  shop: { flex: 1, fontSize: 19, fontWeight: '700', color: colors.ink },
  time: { fontSize: 15, color: colors.muted, marginTop: 3 },
  outcome: { fontSize: 16, color: colors.ink, marginTop: 4 },
  note: { fontSize: 16, color: colors.muted, marginTop: 4 },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
  },
  badgeSynced: { color: colors.synced, backgroundColor: colors.syncedBg },
  badgeWaiting: { color: colors.waiting, backgroundColor: colors.waitingBg },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  primaryButton: {
    minHeight: 56,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.8 },
  primaryButtonText: { fontSize: 18, fontWeight: '700', color: colors.onPrimary },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    marginTop: 4,
  },
  testLabel: { fontSize: 14, color: colors.muted, flex: 1 },
});
