import React, { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { DnsAggregate, NetworkRule, Routes } from '../models';
import {
  AccessBadge,
  Button,
  EmptyState,
  Label,
  Page,
  PermissionBadge,
  RiskIndicator,
  SectionHeader,
  SecurityAlert,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { ACCESS_TYPES, accessState } from '../core/security.cjs';
import { AiAnswer } from '../components/ai';
import { useAiAnswer } from '../state/useAi';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
export default function AppDetails({
  route,
}: NativeStackScreenProps<Routes, 'AppDetails'>) {
  const { data, act, trust, colors } = useSecurity();
  const a = data.apps.find(
    (item) => item.packageName === route.params.packageName,
  );
  const [icon, setIcon] = useState('');
  const [hash, setHash] = useState('');
  const [hashing, setHashing] = useState(false);
  const ai = useAiAnswer();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [lookups, setLookups] = useState<DnsAggregate[] | null>(null);
  const [appRule, setAppRule] = useState<NetworkRule | undefined>();
  const loadNetwork = async (live: () => boolean) => {
    try {
      const pkg = route.params.packageName;
      const [rows, status] = await Promise.all([
        NativeSecurity.dnsActivity(),
        NativeSecurity.networkStatus(),
      ]);
      if (!live()) return;
      setLookups(
        (JSON.parse(rows) as DnsAggregate[])
          .filter((r) => r.packageName === pkg)
          .sort((a, b) => b.queries - a.queries),
      );
      setAppRule(
        (JSON.parse(status).rules as NetworkRule[]).find(
          (r) => r.type === 'app' && r.value === pkg,
        ),
      );
    } catch {
      if (live()) setLookups(null);
    }
  };
  useEffect(() => {
    let live = true;
    void NativeSecurity.appIcon(route.params.packageName)
      .then((value) => {
        if (live) setIcon(value);
      })
      .catch(() => {});
    void loadNetwork(() => live);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route.params.packageName]);
  if (!a)
    return (
      <Page>
        <EmptyState
          title="Application unavailable"
          detail="The application may have been removed or is not visible in the latest scan."
        />
      </Page>
    );
  const trusted = data.trusted.includes(a.packageName);
  const access = ACCESS_TYPES.flatMap((type) => {
    const state = accessState(a, type.id);
    return state ? [{ type, state }] : [];
  });
  return (
    <Page>
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        {icon ? (
          <Image source={{ uri: icon }} style={{ width: 56, height: 56 }} />
        ) : null}
        <View style={{ flex: 1, gap: 4 }}>
          <Label size={27} weight="500">
            {a.name}
          </Label>
          <Label muted size={12}>
            {a.packageName}
          </Label>
          <RiskIndicator count={a.findings.filter(f => f.severity !== 'neutral').length} trusted={trusted} informational={a.findings.filter(f => f.severity === 'neutral').length} />
        </View>
      </View>
      <Button
        title="Open Android application settings"
        onPress={() => {
          void act(() => NativeSecurity.openSettings(`app:${a.packageName}`));
        }}
      />
      <SectionHeader title="Installation" />
      <Surface>
        <SettingsRow title="Version" value={a.version} />
        <SettingsRow
          title="Install source"
          detail={a.installer ?? 'Unavailable — no source was inferred'}
        />
        <SettingsRow
          title="Installed"
          detail={new Date(a.firstInstall).toLocaleString()}
        />
        <SettingsRow
          title="Updated"
          detail={new Date(a.lastUpdate).toLocaleString()}
        />
        <SettingsRow
          title="Package type"
          value={a.system ? 'System' : 'User installed'}
        />
        <SettingsRow title="APK parts" value={`${a.splitApks + 1}`} />
      </Surface>
      {data.settings.aiEnabled === 'true' ? (
        <View style={{ gap: 10 }}>
          <SectionHeader title="Tessiv AI" detail="On-device explanations of the findings below. Tessiv's rules stay in charge." />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(
              [
                ['Explain with Tessiv AI', 'explain'],
                ['Why was this flagged?', 'why'],
                ['Recommended actions', 'actions'],
              ] as const
            ).map(([label, task]) => (
              <View key={task} style={{ minWidth: 150, flexGrow: 1 }}>
                <Button secondary title={label} disabled={ai.busy} onPress={() => void ai.run(task, { packageName: a.packageName })} />
              </View>
            ))}
            <View style={{ minWidth: 150, flexGrow: 1 }}>
              <Button secondary title="Ask about this app" onPress={() => nav.navigate('AskTessiv', { packageName: a.packageName, appName: a.name })} />
            </View>
          </View>
          <AiAnswer answer={ai} />
        </View>
      ) : null}
      <SectionHeader
        title="Review signals"
        detail="Heuristics identify capabilities to review; they are not malware verdicts."
      />
      {a.findings.length ? (
        a.findings.map((f) => (
          <SecurityAlert
            key={f.id}
            tone={f.severity}
            title={`${f.priority ?? (f.severity === 'danger' ? 'critical' : 'moderate')}: ${f.explanation}`}
            detail={f.recommendation}
          />
        ))
      ) : (
        <Label muted>
          No rules produced findings. This does not establish that the app is
          safe.
        </Label>
      )}
      <Surface>
        <SettingsRow
          title="Trust this application"
          detail="Your classification keeps findings visible and excludes it from review counts."
          switchValue={trusted}
          onSwitch={(v) => {
            void trust(a.packageName, v);
          }}
        />
        <SettingsRow
          title="Accessibility service declared"
          value={a.accessibilityDeclared ? 'Yes' : 'No'}
        />
        <SettingsRow
          title="Administrator receiver declared"
          value={a.adminDeclared ? 'Yes' : 'No'}
        />
      </Surface>
      <SectionHeader
        title="Access"
        detail="Runtime permissions and special access this app requests, as of your last scan."
      />
      <Surface>
        {access.length ? (
          access.map(({ type, state }) => (
            <Pressable
              key={type.id}
              accessibilityRole="button"
              accessibilityLabel={`${type.label}, ${state}. Open Android settings`}
              onPress={() => {
                void act(() =>
                  NativeSecurity.openSettings(
                    type.kind === 'permission' ? `app:${a.packageName}` : type.settings,
                  ),
                );
              }}
              style={{ padding: 14, gap: 4, borderBottomColor: colors.divider, borderBottomWidth: 0.5 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Label size={14} weight="500" style={{ flex: 1 }}>
                  {type.label}
                </Label>
                <AccessBadge state={state} />
              </View>
              <Label muted size={12}>
                {type.detail}
              </Label>
            </Pressable>
          ))
        ) : (
          <SettingsRow
            title={a.special ? 'No sensitive access requested' : 'Rescan to read special access'}
          />
        )}
      </Surface>
      <SectionHeader
        title="Permissions"
        detail="Grant state is a scan-time snapshot; open Android settings to change access."
      />
      <Surface>
        {a.permissions.length ? (
          a.permissions.map((p) => (
            <View
              key={p.name}
              style={{
                padding: 14,
                borderBottomColor: colors.divider,
                borderBottomWidth: 0.5,
                gap: 6,
              }}
            >
              <Label size={13}>
                {p.name.replace('android.permission.', '')}
              </Label>
              <PermissionBadge granted={p.granted} />
            </View>
          ))
        ) : (
          <SettingsRow title="No requested permissions returned" />
        )}
      </Surface>
      <SectionHeader
        title="Signing certificates"
        detail="SHA-256 fingerprints; a certificate is not a security verdict."
      />
      {a.certificates.map((cert) => (
        <Label key={cert} muted size={11}>
          {cert}
        </Label>
      ))}
      <Button
        secondary
        disabled={!a.apkReadable || hashing}
        title={
          hashing
            ? 'Hashing APK files…'
            : a.apkReadable
              ? 'Calculate APK fingerprints'
              : 'APK files unreadable'
        }
        onPress={() => {
          setHashing(true);
          void act(() => NativeSecurity.hashApk(a.packageName)).then(
            (result) => {
              if (result) setHash(JSON.stringify(JSON.parse(result), null, 2));
              setHashing(false);
            },
          );
        }}
      />
      {hash ? (
        <Label muted size={12}>
          {hash}
        </Label>
      ) : null}
      <SectionHeader
        title="Network activity"
        detail="Hostnames this app looked up while the DNS monitor ran."
      />
      <Surface>
        <SettingsRow
          title="Refuse all lookups from this app"
          detail="Most connections fail without DNS. Hard-coded addresses and the app's own encrypted DNS are not affected. Applies while the DNS monitor runs."
          switchValue={appRule !== undefined}
          onSwitch={(v) => {
            void act(() => NativeSecurity.setNetworkRule(`app:${a.packageName}`, v)).then(() =>
              loadNetwork(() => true),
            );
          }}
        />
        {lookups === null ? (
          <SettingsRow title="Lookup history unavailable" />
        ) : lookups.length ? (
          lookups.slice(0, 30).map((l) => (
            <SettingsRow
              key={l.id}
              title={l.domain}
              detail={`Last ${new Date(l.lastSeen).toLocaleString()}${l.blocked ? ` · ${l.blocked} refused` : ''}`}
              value={`${l.queries}`}
            />
          ))
        ) : (
          <SettingsRow
            title="No lookups recorded"
            detail="None observed while the monitor ran, or history was cleared."
          />
        )}
      </Surface>
    </Page>
  );
}
