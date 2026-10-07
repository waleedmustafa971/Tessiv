import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ActivityTimeline,
  Button,
  Label,
  Page,
  SectionHeader,
  SecurityStatusCard,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import type { NetworkStatus, Routes } from '../models';
import {
  protectionStatus,
  reviewCount,
  appPriority,
  integritySummary,
} from '../core/security.cjs';
export default function Home() {
  const { data, scanning, scan } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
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
      return () => {
        live = false;
      };
    }, []),
  );
  const review = data.apps.filter(
    (a) => reviewCount(a) > 0 && !data.trusted.includes(a.packageName),
  ).length;
  const device = integritySummary(data.integrity);
  const status = protectionStatus({
    dnsMonitor: network?.running ?? false,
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
