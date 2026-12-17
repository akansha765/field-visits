import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { randomUUID } from 'expo-crypto';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState, BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { FakeServer } from './src/fakeServer';
import { LogVisitScreen } from './src/LogVisitScreen';
import { colors } from './src/theme';
import { TodayScreen } from './src/TodayScreen';
import type { VisitDraft } from './src/types';
import { VisitLog } from './src/visitLog';

const visitLog = new VisitLog(AsyncStorage, new FakeServer().receive, randomUUID);

const EMPTY_DRAFT: VisitDraft = { shopName: '', outcome: null, note: '' };

export default function App() {
  const state = useSyncExternalStore(visitLog.subscribe, visitLog.getState, visitLog.getState);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [screen, setScreen] = useState<'today' | 'form'>('today');
  const [draft, setDraft] = useState(EMPTY_DRAFT); // kept here so going back doesn't lose it
  const [connected, setConnected] = useState(true);
  const [noSignal, setNoSignal] = useState(false);
  const [, refresh] = useState(0);

  function load() {
    setLoadState('loading');
    visitLog.load().then(
      () => setLoadState('ready'),
      () => setLoadState('failed'),
    );
  }
  useEffect(load, []);

  // Real connection changes. "Unknown" counts as connected: trying and failing is harmless.
  useEffect(() => NetInfo.addEventListener((net) => setConnected(net.isConnected !== false)), []);
  useEffect(() => visitLog.setOnline(connected && !noSignal), [connected, noSignal]);

  // Timers stop while the phone is locked, so catch up when the app comes back.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status !== 'active') return;
      void visitLog.retryNow();
      refresh((n) => n + 1); // it may be a new day
    });
    return () => subscription.remove();
  }, []);

  // Android back button: leave the form, not the app.
  useEffect(() => {
    if (screen !== 'form') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setScreen('today');
      return true;
    });
    return () => subscription.remove();
  }, [screen]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={styles.app}>
        {loadState === 'loading' && <Text style={styles.message}>Opening your visits…</Text>}
        {loadState === 'failed' && (
          <View>
            <Text style={styles.message}>
              Could not open the visits stored on this phone. They have not been deleted.
            </Text>
            <Pressable onPress={load} style={styles.retry} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        )}
        {loadState === 'ready' && screen === 'today' && (
          <TodayScreen
            state={state}
            noSignal={noSignal}
            onNoSignalChange={setNoSignal}
            onRetry={() => void visitLog.retryNow()}
            onLogVisit={() => setScreen('form')}
          />
        )}
        {loadState === 'ready' && screen === 'form' && (
          <LogVisitScreen
            draft={draft}
            onDraftChange={setDraft}
            onBack={() => setScreen('today')}
            onSave={async (visit) => {
              await visitLog.add(visit);
              setDraft(EMPTY_DRAFT);
              setScreen('today');
            }}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: colors.background },
  message: { fontSize: 18, color: colors.ink, padding: 20 },
  retry: { minHeight: 48, paddingHorizontal: 20, justifyContent: 'center' },
  retryText: { fontSize: 18, fontWeight: '700', color: colors.primary },
});
