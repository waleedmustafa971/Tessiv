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
import { ACCESS_TYPES, accessState, PRIORITY_WORDS } from '../core/security.cjs';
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
          title="App not found"
          detail="It may have been removed since the last check."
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
        title="Open this app in Android settings"
        onPress={() => {
          void act(() => NativeSecurity.openSettings(`app:${a.packageName}`));
        }}
      />
      <SectionHeader title="About this app" />
      <Surface>
        <SettingsRow title="Version" value={a.version} />
        <SettingsRow
          title="Installed from"
          detail={a.installer === 'com.android.vending' ? 'Google Play' : a.installer ?? 'Unknown: Android did not say'}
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
          title="Type"
          value={a.system ? 'Came with the phone' : 'Installed later'}
        />
        <SettingsRow title="App ID" detail={a.packageName} />
      </Surface>
      {data.settings.aiEnabled === 'true' ? (
        <View style={{ gap: 10 }}>
          <SectionHeader title="Tessiv AI" detail="Plain explanations, made on your phone. Tessiv's own checks still decide what matters." />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(
              [
                ['Explain with Tessiv AI', 'explain'],
                ['Why did Tessiv point this out?', 'why'],
                ['What should I do?', 'actions'],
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
        title="What Tessiv noticed"
        detail="Things this app can do that are worth knowing. They are not proof the app is harmful."
      />
      {a.findings.length ? (
        a.findings.map((f) => (
          <SecurityAlert
            key={f.id}
            tone={f.severity}
            title={`${PRIORITY_WORDS[f.priority === 'informational' ? 'informational' : f.severity === 'danger' ? 'critical' : f.priority ?? 'moderate']}: ${f.explanation}`}
            detail={f.recommendation}
          />
        ))
      ) : (
        <Label muted>
          Tessiv noticed nothing about this app. That is good, but not a
          guarantee that it is safe.
        </Label>
      )}
      <Surface>
        <SettingsRow
          title="I trust this app"
          detail="Tessiv stops counting it as needing a look. What it noticed stays visible."
          switchValue={trusted}
          onSwitch={(v) => {
            void trust(a.packageName, v);
          }}
        />
        <SettingsRow
          title="Can ask to control the screen (accessibility)"
          value={a.accessibilityDeclared ? 'Yes' : 'No'}
        />
        <SettingsRow
          title="Can ask to manage the phone (device admin)"
          value={a.adminDeclared ? 'Yes' : 'No'}
        />
      </Surface>
      <SectionHeader
        title="Powerful access"
        detail="Sensitive things this app can ask for, as of the last check."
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
            title={a.special ? 'Asks for nothing sensitive' : 'Check your apps again to see this'}
          />
        )}
      </Surface>
      <SectionHeader
        title="All permissions"
        detail="As of the last check. Change them in Android settings."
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
          <SettingsRow title="Asks for no permissions" />
        )}
      </Surface>
      <SectionHeader
        title="Developer's signature"
        detail="A unique code that shows who built this app. It says who made it, not whether it is safe."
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
            ? 'Checking the app file…'
            : a.apkReadable
              ? 'Compare app file with known spyware'
              : "Android doesn't let Tessiv read this app's file"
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
        title="Websites this app asked for"
        detail="Seen while website watch was on."
      />
      <Surface>
        <SettingsRow
          title="Block every website for this app"
          detail="Stops most of its internet while website watch is on. To cut it off completely, use the internet blocker."
          switchValue={appRule !== undefined}
          onSwitch={(v) => {
            void act(() => NativeSecurity.setNetworkRule(`app:${a.packageName}`, v)).then(() =>
              loadNetwork(() => true),
            );
          }}
        />
        {lookups === null ? (
          <SettingsRow title="Website history unavailable" />
        ) : lookups.length ? (
          lookups.slice(0, 30).map((l) => (
            <SettingsRow
              key={l.id}
              title={l.domain}
              detail={`Last ${new Date(l.lastSeen).toLocaleString()}${l.blocked ? ` · ${l.blocked} blocked` : ''}`}
              value={`${l.queries}`}
            />
          ))
        ) : (
          <SettingsRow
            title="No websites seen yet"
            detail="None while website watch was on, or the history was cleared."
          />
        )}
      </Surface>
    </Page>
  );
}
