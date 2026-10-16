import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { Finding, IndicatorStatus, InstalledApplication, Routes } from '../models';
import { Button, Label, Page, SectionHeader, SecurityAlert, SettingsRow, Surface } from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { spywareSummary } from '../core/security.cjs';

export default function SpywareCheck() {
  const { data, scan, scanning, colors } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [pack, setPack] = useState<IndicatorStatus | null>(null);
  useEffect(() => {
    NativeSecurity.indicatorStatus()
      .then((raw) => setPack(JSON.parse(raw)))
      .catch(() => setPack(null));
  }, []);

  const scanned = Boolean(data.settings.lastScan);
  const summary = spywareSummary(data.apps, data.trusted) as {
    groups: { id: string; title: string; apps: { app: InstalledApplication; trusted: boolean; findings: Finding[] }[] }[];
    serious: number;
  };
  const title = !scanned
    ? 'Not checked yet'
    : summary.serious
      ? `${summary.serious} app${summary.serious === 1 ? '' : 's'} to check`
      : 'No known spyware found';
  const tone = summary.serious ? colors.danger : colors.secondary;
  const source = pack?.verified ? pack.sources.find((s) => s.id === 'assoechap') : undefined;

  return (
    <Page>
      <Surface style={{ padding: 22, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone }} />
          <Label muted size={12}>
            SPYWARE AND FAKE-APP CHECK
          </Label>
        </View>
        <Label size={26} weight="500" style={{ color: summary.serious ? colors.danger : colors.text }}>
          {title}
        </Label>
        <Label muted size={14}>
          {!scanned
            ? 'Tessiv compares every installed app with known stalkerware, official app signatures and the signs hidden monitoring apps leave.'
            : summary.serious
              ? 'Some apps match known stalkerware, look like fake copies, or hide while holding monitoring access. Read each one before acting.'
              : 'No installed app matched the known stalkerware or fake-app checks. This does not prove the phone is clean: new or unlisted spyware can be missed.'}
        </Label>
        <Button title={scanning ? 'Checking apps…' : scanned ? 'Check again' : 'Check now'} disabled={scanning} onPress={() => void scan()} />
        {scanned ? (
          <Label muted size={12}>
            Last checked {new Date(Number(data.settings.lastScan)).toLocaleString()}
          </Label>
        ) : null}
      </Surface>

      {summary.groups.map((group) => (
        <View key={group.id} style={{ gap: 8 }}>
          <SectionHeader title={group.title} />
          <Surface>
            {group.apps.map(({ app, trusted, findings }) => (
              <SettingsRow
                key={app.packageName}
                title={app.name}
                detail={`${trusted ? 'Marked trusted by you · ' : ''}${findings[0]?.explanation ?? ''}`}
                onPress={() => nav.navigate('AppDetails', { packageName: app.packageName })}
              />
            ))}
          </Surface>
        </View>
      ))}

      {summary.groups.some((g) => g.id === 'known' || g.id === 'hidden') ? (
        <SecurityAlert
          tone="danger"
          title="If you think someone is monitoring you"
          detail="Removing a monitoring app can alert the person who installed it. If you feel unsafe, contact a support service or someone you trust first, from a device they cannot access. Keep a note or screenshot of what you found before removing anything."
        />
      ) : null}

      <SectionHeader title="What Tessiv checks" />
      <Label muted size={13}>
        {pack?.verified
          ? `${pack.stalkerware} kinds of stalkerware, ${pack.advanced ?? 0} kinds of advanced spyware (such as Pegasus and Predator) and ${pack.watchware} monitoring apps, recognised by ${pack.packages} app IDs, ${pack.certificates} developer signatures and ${pack.samples} known app files. Real signatures of ${pack.officialApps} popular apps, so fake copies stand out. Plus apps that hide their icon while they can see your screen, read notifications or manage the phone, and apps pretending to be part of Android.`
          : pack
            ? `${pack.error ?? 'The spyware list is unavailable.'} Only the hidden-app checks run.`
            : 'Reading the spyware list…'}
      </Label>
      {pack?.verified && source ? (
        <Label muted size={12}>
          Spyware list {pack.version}, checked for tampering. Stalkerware data from{' '}
          <Label size={12} style={{ color: colors.accent }}>
            {source.name}
          </Label>{' '}
          ({source.license}); advanced spyware data from Amnesty International and the MVT project. Website watch also blocks
          {' '}{pack.domains} known spyware servers unless you turn that off in the Internet tab.
        </Label>
      ) : null}
      <Label muted size={12}>
        Everything is checked on this phone. Nothing about your apps is sent anywhere.
      </Label>
    </Page>
  );
}
