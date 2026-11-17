import React, { useCallback, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityTimeline,
  Button,
  Gauge,
  Icon,
  Label,
  Page,
  SectionHeader,
  StatusRing,
  Surface,
  Tile,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import type { BlockerStatus, NetworkStatus, Routes, Vitals } from '../models';
import {
  appPriority,
  dashboardAreas,
  formatBytes,
  formatRate,
  heatLevel,
  HEAT_LABELS,
  PRIORITY_WORDS,
  spywareSummary,
  trafficRate,
  usage,
  zeroClickChecklist,
} from '../core/security.cjs';

type Area = { id: string; title: string; state: 'good' | 'warning' | 'danger' | 'unknown'; words: string };
const BAR_ORDER = ['critical', 'high', 'moderate', 'informational', 'no_findings', 'trusted'] as const;

export default function Home() {
  const { data, scanning, scan, checking, checkDevice, colors } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null);
  const [hardening, setHardening] = useState<{ api: number; uptime: number; advancedProtection: string } | null>(null);
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [rates, setRates] = useState<{ down: number | null; up: number | null }>({ down: null, up: null });
  const previous = useRef<Vitals['traffic'] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      const load = <T,>(call: () => Promise<string>, set: (v: T | null) => void) =>
        call()
          .then((s) => live && set(JSON.parse(s)))
          .catch(() => live && set(null));
      load(NativeSecurity.networkStatus, setNetwork);
      load(NativeSecurity.blockerStatus, setBlocker);
      load(NativeSecurity.hardeningStatus, setHardening);
      // Live readings refresh every 2 seconds only while Home is on screen.
      const read = () =>
        NativeSecurity.deviceVitals()
          .then((raw) => {
            if (!live) return;
            const next: Vitals = JSON.parse(raw);
            setRates({ down: trafficRate(previous.current, next.traffic, 'rx'), up: trafficRate(previous.current, next.traffic, 'tx') });
            previous.current = next.traffic;
            setVitals(next);
          })
          .catch(() => live && setVitals(null));
      void read();
      const timer = setInterval(() => void read(), 2000);
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, []),
  );

  const zeroClick = zeroClickChecklist({ integrity: data.integrity ?? null, hardening, apps: data.apps, settings: data.settings, network, trusted: data.trusted });
  const board = dashboardAreas({ apps: data.apps, trusted: data.trusted, settings: data.settings, integrity: data.integrity, network, blocker, zeroClick }) as {
    areas: Area[];
    headline: string;
    detail: string;
    attention: number;
  };
  const tone = (s: Area['state']) => (s === 'danger' ? colors.danger : s === 'warning' ? colors.warning : s === 'good' ? colors.accent : colors.divider);
  const open = (id: string) => {
    if (id === 'apps') nav.navigate('Main', { screen: 'Applications' } as never);
    else if (id === 'spyware') nav.navigate('SpywareCheck');
    else if (id === 'phone') nav.navigate('DeviceCheck');
    else if (id === 'zeroclick') nav.navigate('ZeroClick');
    else nav.navigate('Main', { screen: 'Network' } as never);
  };
  const checkEverything = async () => {
    await scan();
    await checkDevice();
  };

  const memory = vitals?.memory ? usage(vitals.memory.total, vitals.memory.available) : null;
  const storage = vitals?.storage ? usage(vitals.storage.total, vitals.storage.free) : null;
  const temperature = vitals?.battery?.temperature ?? null;
  const heat = heatLevel({ temperature: temperature ?? undefined, thermalStatus: vitals?.thermalStatus ?? undefined });
  const batteryLevel = vitals?.battery?.level ?? null;
  const cacheTotal = data.settings.cacheTotal ? Number(data.settings.cacheTotal) : null;
  const spies = spywareSummary(data.apps, data.trusted).serious;
  const zcTodo = zeroClick.items.filter((i: { status: string }) => i.status === 'todo').length;
  const scanned = Boolean(data.settings.lastScan);
  const counts = BAR_ORDER.map((p) => ({ p, n: data.apps.filter((a) => appPriority(a, data.trusted) === p).length }));
  const barColor = (p: string) =>
    p === 'critical' || p === 'high' ? colors.danger : p === 'moderate' ? colors.warning : p === 'informational' ? colors.secondary : colors.accent;

  return (
    <Page>
      <Surface style={{ padding: 22, gap: 18, alignItems: 'center' }}>
        <StatusRing parts={board.areas.map((a) => tone(a.state))} size={176}>
          <Icon name="shield" size={30} color={board.attention ? colors.warning : colors.accent} />
          <Label size={17} weight="600" style={{ textAlign: 'center', marginTop: 6, lineHeight: 22 }}>
            {board.headline}
          </Label>
        </StatusRing>
        <Label muted size={13} style={{ textAlign: 'center' }}>
          {board.detail}
        </Label>
        <View style={{ alignSelf: 'stretch', gap: 2 }}>
          {board.areas.map((a) => (
            <Pressable
              key={a.id}
              accessibilityRole="button"
              accessibilityLabel={`${a.title}: ${a.words}`}
              onPress={() => open(a.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, minHeight: 44 }}
            >
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: a.state === 'unknown' ? colors.secondary : tone(a.state) }} />
              <Label size={15} weight="500" style={{ flex: 1 }}>
                {a.title}
              </Label>
              <Label size={13} style={{ color: a.state === 'danger' ? colors.danger : a.state === 'warning' ? colors.warning : colors.secondary }}>
                {a.words}
              </Label>
              <Icon name="chevron" size={15} />
            </Pressable>
          ))}
        </View>
        <View style={{ alignSelf: 'stretch' }}>
          <Button
            title={scanning || checking ? 'Checking your phone…' : scanned ? 'Check my phone again' : 'Check my phone now'}
            disabled={scanning || checking}
            onPress={() => void checkEverything()}
          />
        </View>
        {scanned ? (
          <Label muted size={12}>
            Last checked {new Date(Number(data.settings.lastScan)).toLocaleString()}
          </Label>
        ) : null}
      </Surface>

      <SectionHeader title="Protect yourself" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Tile icon="spy" title="Find spyware" note={!scanned ? 'Not checked yet' : spies ? `${spies} to check` : 'None found'} tone={spies ? 'danger' : undefined} onPress={() => nav.navigate('SpywareCheck')} />
        <Tile icon="zap" title="Zero-click protection" note={hardening ? (zcTodo ? `${zcTodo} step${zcTodo === 1 ? '' : 's'} to do` : 'Steps done') : 'See the steps'} tone={zcTodo ? 'warning' : undefined} onPress={() => nav.navigate('ZeroClick')} />
        <Tile icon="message" title="Check a message" note="Texts, links, screenshots, QR codes" onPress={() => nav.navigate('ScamCheck')} />
        <Tile icon="block" title="Block apps' internet" note={blocker?.running ? `Blocking ${blocker.blocked.length}` : 'Choose apps'} onPress={() => nav.navigate('Blocker')} />
        <Tile icon="broom" title="Free up space" note={cacheTotal !== null ? `${formatBytes(cacheTotal)} to free` : 'Clear temporary files'} onPress={() => nav.navigate('CacheCleaner')} />
        {data.settings.aiEnabled === 'true' ? (
          <Tile icon="chat" title="Ask Tessiv" note="Questions in plain words" onPress={() => nav.navigate('AskTessiv')} />
        ) : (
          <Tile icon="lock" title="Phone settings" note="Screen lock, updates and more" onPress={() => nav.navigate('DeviceCheck')} />
        )}
      </View>

      <SectionHeader title="Your phone right now" detail="Updates every 2 seconds while you look." />
      <Surface style={{ padding: 18, gap: 18 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Gauge
            label="Memory"
            value={memory ? `${memory.percent}%` : '—'}
            percent={memory?.percent ?? null}
            tone={vitals?.memory?.low ? 'danger' : memory && memory.percent >= 85 ? 'warning' : 'normal'}
          />
          <Gauge
            label="Storage"
            value={storage ? `${storage.percent}%` : '—'}
            percent={storage?.percent ?? null}
            tone={storage && storage.percent >= 95 ? 'danger' : storage && storage.percent >= 85 ? 'warning' : 'normal'}
          />
          <Gauge
            label={vitals?.battery?.charging ? 'Charging' : 'Battery'}
            value={batteryLevel !== null ? `${Math.round(batteryLevel)}%` : '—'}
            percent={batteryLevel}
            tone={batteryLevel !== null && batteryLevel <= 15 && !vitals?.battery?.charging ? 'danger' : 'normal'}
          />
          <Gauge
            label="Heat"
            value={HEAT_LABELS[heat as keyof typeof HEAT_LABELS]}
            // 25 °C empty, 50 °C full. The battery sensor is the only temperature apps can read.
            percent={temperature !== null ? ((temperature - 25) / 25) * 100 : null}
            tone={heat === 'very_hot' ? 'danger' : heat === 'hot' || heat === 'warm' ? 'warning' : 'normal'}
          />
        </View>
        <Label muted size={12}>
          {[
            storage && vitals?.storage ? `${formatBytes(vitals.storage.free)} free space` : null,
            temperature !== null ? `Battery ${temperature.toFixed(1)} °C` : null,
            `Downloading ${formatRate(rates.down)}`,
            `Uploading ${formatRate(rates.up)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Label>
      </Surface>

      <SectionHeader title="Your apps" detail={scanned ? `${data.apps.length} apps checked` : 'Check your phone to see your apps here.'} />
      {scanned ? (
        <Surface style={{ padding: 18, gap: 12 }}>
          <View style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', backgroundColor: colors.divider }}>
            {counts.filter((c) => c.n).map((c) => (
              <View key={c.p} style={{ flex: c.n, backgroundColor: barColor(c.p), opacity: c.p === 'trusted' ? 0.55 : 1 }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            {counts.filter((c) => c.n).map((c) => (
              <View key={c.p} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: barColor(c.p), opacity: c.p === 'trusted' ? 0.55 : 1 }} />
                <Label size={12}>
                  {PRIORITY_WORDS[c.p]} {c.n}
                </Label>
              </View>
            ))}
          </View>
          <Label muted size={12}>
            These describe what apps can do, not proof that an app is harmful. Only you can mark an app as trusted.
          </Label>
        </Surface>
      ) : null}

      <SectionHeader title="Recent activity" />
      {data.events.length ? (
        data.events.slice(0, 3).map((e) => <ActivityTimeline key={e.id} event={e} onPress={() => nav.navigate('EventDetails', { id: e.id })} />)
      ) : (
        <Label muted>Nothing yet. What Tessiv finds and does will show up here.</Label>
      )}
      <Label muted size={12}>
        Everything is checked on your phone. No account, no ads, nothing sent anywhere. Finding nothing is good news, but
        not a guarantee.
      </Label>
    </Page>
  );
}
