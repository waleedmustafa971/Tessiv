import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityTimeline,
  Button,
  Label,
  Meter,
  Page,
  SectionHeader,
  SecurityStatusCard,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import type { BlockerStatus, NetworkStatus, Routes, Vitals } from '../models';
import {
  protectionStatus,
  reviewCount,
  appPriority,
  integritySummary,
  formatBytes,
  formatRate,
  heatLevel,
  HEAT_LABELS,
  trafficRate,
  usage,
} from '../core/security.cjs';
const THERMAL = ['None', 'Light', 'Moderate', 'Severe', 'Critical', 'Emergency', 'Shutdown'];
export default function Home() {
  const { data, scanning, scan } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [vitals, setVitals] = useState<Vitals | null>(null);
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null);
  const [rates, setRates] = useState<{ down: number | null; up: number | null }>({ down: null, up: null });
  const previous = useRef<Vitals['traffic'] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      NativeSecurity.networkStatus()
        .then((s) => {
          if (live) setNetwork(JSON.parse(s));
        })
        .catch(() => {
          if (live) setNetwork(null);
        });
      NativeSecurity.blockerStatus()
        .then((s) => {
          if (live) setBlocker(JSON.parse(s));
        })
        .catch(() => {
          if (live) setBlocker(null);
        });
      // Live readings refresh every 2 seconds only while Home is on screen.
      const read = () =>
        NativeSecurity.deviceVitals()
          .then((raw) => {
            if (!live) return;
            const next: Vitals = JSON.parse(raw);
            setRates({
              down: trafficRate(previous.current, next.traffic, 'rx'),
              up: trafficRate(previous.current, next.traffic, 'tx'),
            });
            previous.current = next.traffic;
            setVitals(next);
          })
          .catch(() => {
            if (live) setVitals(null);
          });
      void read();
      const timer = setInterval(() => void read(), 2000);
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, []),
  );
  const memory = vitals?.memory ? usage(vitals.memory.total, vitals.memory.available) : null;
  const storage = vitals?.storage ? usage(vitals.storage.total, vitals.storage.free) : null;
  const temperature = vitals?.battery?.temperature ?? null;
  const heat = heatLevel({ temperature: temperature ?? undefined, thermalStatus: vitals?.thermalStatus ?? undefined });
  const batteryLevel = vitals?.battery?.level ?? null;
  const cacheTotal = data.settings.cacheTotal ? Number(data.settings.cacheTotal) : null;
  const heatDetail = [
    temperature !== null ? `Battery ${temperature.toFixed(1)} °C` : null,
    vitals?.thermalStatus != null ? `Thermal: ${THERMAL[vitals.thermalStatus] ?? vitals.thermalStatus}` : null,
  ].filter(Boolean).join(' · ');
  const review = data.apps.filter(
    (a) => reviewCount(a) > 0 && !data.trusted.includes(a.packageName),
  ).length;
  const device = integritySummary(data.integrity);
  const status = protectionStatus({
    dnsMonitor: network?.running ?? false,
    blockedApps: blocker?.running ? blocker.blocked.length : 0,
    findings: review,
    deviceReview: device.review,
    lastScan: Number(data.settings.lastScan),
  });
  const watch = data.settings.backgroundWatch ?? 'off';
  const goto = (tab: string) => nav.navigate('Main', { screen: tab } as never);
  return (
    <Page>
      <View style={{ gap: 4 }}>
        <Label size={34} weight="500">
          Your device, understood.
        </Label>
        <Label muted size={13}>
          {data.settings.lastScan
            ? `Last audit ${new Date(Number(data.settings.lastScan)).toLocaleString()}`
            : 'Your first application audit is ready to run.'}
        </Label>
      </View>
      <SecurityStatusCard {...status} />
      <SectionHeader title="Live status" detail="Updates every 2 seconds while this screen is open." />
      <Surface style={{ padding: 20, gap: 22 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
          <Meter
            title="Memory (RAM)"
            value={memory ? `${memory.percent}% used` : 'Unavailable'}
            detail={memory && vitals?.memory ? `${formatBytes(memory.used)} of ${formatBytes(vitals.memory.total)}${vitals.memory.low ? ' · low' : ''}` : undefined}
            percent={memory?.percent ?? null}
            tone={vitals?.memory?.low ? 'danger' : memory && memory.percent >= 85 ? 'warning' : 'normal'}
          />
          <Meter
            title="Internal storage"
            value={storage ? `${storage.percent}% used` : 'Unavailable'}
            detail={storage && vitals?.storage ? `${formatBytes(vitals.storage.free)} free of ${formatBytes(vitals.storage.total)}` : undefined}
            percent={storage?.percent ?? null}
            tone={storage && storage.percent >= 95 ? 'danger' : storage && storage.percent >= 85 ? 'warning' : 'normal'}
          />
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
          <Meter
            title="Heat"
            value={HEAT_LABELS[heat as keyof typeof HEAT_LABELS]}
            detail={heatDetail || undefined}
            // Scale: 25 C empty, 50 C full. The battery sensor is the only temperature apps can read.
            percent={temperature !== null ? ((temperature - 25) / 25) * 100 : null}
            tone={heat === 'very_hot' ? 'danger' : heat === 'hot' || heat === 'warm' ? 'warning' : 'normal'}
          />
          <Meter
            title="Battery"
            value={batteryLevel !== null ? `${Math.round(batteryLevel)}%` : 'Unavailable'}
            detail={vitals?.battery ? `${vitals.battery.charging ? 'Charging' : 'On battery'}${vitals.powerSave ? ' · battery saver' : ''}` : undefined}
            percent={batteryLevel}
            tone={batteryLevel !== null && batteryLevel <= 15 && !vitals?.battery?.charging ? 'danger' : 'normal'}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 20 }}>
          <View style={{ flex: 1 }}>
            <Label size={20}>{formatRate(rates.down)}</Label>
            <Label muted size={12}>
              Download now
            </Label>
          </View>
          <View style={{ flex: 1 }}>
            <Label size={20}>{formatRate(rates.up)}</Label>
            <Label muted size={12}>
              Upload now
            </Label>
          </View>
        </View>
      </Surface>
      <Surface style={{ padding: 20, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Label muted size={12}>
            APP CACHE
          </Label>
          <Label size={26} weight="500">
            {cacheTotal !== null ? formatBytes(cacheTotal) : 'Not measured'}
          </Label>
          <Label muted size={12}>
            {data.settings.cacheScan
              ? `Measured ${new Date(Number(data.settings.cacheScan)).toLocaleString()}`
              : 'Find out how much space app cache uses.'}
          </Label>
        </View>
        <Button title="Clean Cache" onPress={() => nav.navigate('CacheCleaner')} />
      </Surface>
      <Surface style={{ padding: 20, gap: 12 }}>
        <Label muted size={12}>
          EVERYDAY PROTECTION
        </Label>
        <Label muted size={13}>
          Check for spyware and fake apps, or a suspicious message, link, screenshot or QR code. You can also share text to Tessiv from any app.
        </Label>
        <Button title="Check for Spyware" onPress={() => nav.navigate('SpywareCheck')} />
        <Button secondary title="Check a Message" onPress={() => nav.navigate('ScamCheck')} />
        <Button secondary title="Block Internet for Apps" onPress={() => nav.navigate('Blocker')} />
      </Surface>
      <Surface>
        <View style={{ padding: 20, flexDirection: 'row', gap: 24 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={32}>
              {data.settings.lastScan ? data.apps.length : '—'}
            </Label>
            <Label muted size={12}>
              Applications analyzed
            </Label>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Label size={32}>{data.settings.lastScan ? review : '—'}</Label>
            <Label muted size={12}>
              Require review
            </Label>
          </View>
        </View>
      </Surface>
      <View style={{gap: 8}}>
        <SectionHeader title="Audit priorities" />
        {['critical','high','moderate','informational','trusted','no_findings'].map(priority => (
          <View key={priority} style={{flexDirection:'row', justifyContent:'space-between'}}>
            <Label muted>{priority === 'no_findings' ? 'No rule findings' : priority[0].toUpperCase() + priority.slice(1)}</Label>
            <Label>{data.settings.lastScan ? data.apps.filter(a => appPriority(a, data.trusted) === priority).length : '—'}</Label>
          </View>
        ))}
        <Label muted size={12}>Priorities describe review signals. Only your explicit classification marks an app trusted; no findings does not establish safety. Rescan to apply updated rules.</Label>
      </View>
      {Number(data.settings.unreadablePackages) > 0 ? (
        <Label muted>
          {data.settings.unreadablePackages} packages could not be read. Audit
          results are incomplete.
        </Label>
      ) : null}
      <SectionHeader
        title="Device check"
        detail={
          data.integrity
            ? `Last checked ${new Date(data.integrity.time).toLocaleString()}`
            : 'Lock screen, boot state, debugging and network trust settings.'
        }
      />
      <View style={{ flexDirection: 'row', gap: 24 }}>
        <View style={{ flex: 1 }}>
          <Label size={25}>{data.integrity ? device.review : '—'}</Label>
          <Label muted size={12}>
            To review
          </Label>
        </View>
        <View style={{ flex: 1 }}>
          <Label size={25}>{data.integrity ? device.ok : '—'}</Label>
          <Label muted size={12}>
            As expected
          </Label>
        </View>
      </View>
      <SectionHeader
        title="Network visibility"
        detail={
          network?.running
            ? "DNS monitor running. Lookups through Android's resolver are observed."
            : 'DNS monitor off. Start it in Network to see lookups.'
        }
      />
      <View style={{ flexDirection: 'row', gap: 24 }}>
        <View style={{ flex: 1 }}>
          <Label size={25}>{network?.running ? network.queries : '—'}</Label>
          <Label muted size={12}>
            Lookups observed
          </Label>
        </View>
        <View style={{ flex: 1 }}>
          <Label size={25}>{network?.running ? network.blocked : '—'}</Label>
          <Label muted size={12}>
            Refused by your rules
          </Label>
        </View>
      </View>
      <Label muted size={12}>
        Background watch:{' '}
        {watch === 'off'
          ? 'off. Changes are compared only when you scan.'
          : `about every ${watch} hour${watch === '1' ? '' : 's'}${data.settings.lastBackgroundCheck ? `, last ran ${new Date(Number(data.settings.lastBackgroundCheck)).toLocaleString()}` : ', not run yet'}.`}
      </Label>
      <SectionHeader title="Take a closer look" />
      <View style={{ gap: 10 }}>
        <Button
          title={scanning ? 'Analyzing applications…' : 'Scan Applications'}
          onPress={() => {
            void scan();
          }}
          disabled={scanning}
        />
        {data.settings.aiEnabled === 'true' ? (
          <>
            <Button title="Ask Tessiv" secondary onPress={() => nav.navigate('AskTessiv')} />
            <Button
              title="Summarize Today's Activity"
              secondary
              onPress={() => nav.navigate('AskTessiv', { task: 'summary', days: 1 })}
            />
          </>
        ) : null}
        <Button
          title="Check Device Security"
          secondary
          onPress={() => nav.navigate('DeviceCheck')}
        />
        <Button
          title="Review Permissions"
          secondary
          onPress={() => goto('Privacy')}
        />
        <Button
          title="Inspect Recent Activity"
          secondary
          onPress={() => goto('Activity')}
        />
        <Button
          title="Clean Selected Files"
          secondary
          onPress={() => nav.navigate('Storage')}
        />
        <Button
          title="Open Network Monitor"
          secondary
          onPress={() => goto('Network')}
        />
      </View>
      <SectionHeader
        title="Recent activity"
        detail={`${data.events.length} retained events available in this view`}
      />
      {data.events.length ? (
        data.events
          .slice(0, 3)
          .map((e) => (
            <ActivityTimeline
              key={e.id}
              event={e}
              onPress={() => nav.navigate('EventDetails', { id: e.id })}
            />
          ))
      ) : (
        <Label muted>
          No activity recorded yet. Actions you perform will appear here.
        </Label>
      )}
      <Label muted size={12}>
        Local processing. No account, analytics, or telemetry. A lack of
        findings is not proof that your device is secure.
      </Label>
    </Page>
  );
}
