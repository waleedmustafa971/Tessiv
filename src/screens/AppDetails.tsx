import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { Routes } from '../models';
import {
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
  useEffect(() => {
    let live = true;
    void NativeSecurity.appIcon(route.params.packageName)
      .then((value) => {
        if (live) setIcon(value);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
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
      <SectionHeader title="Network activity" />
      <Label muted>
        Monitoring unavailable. No destinations or application attribution were
        inferred.
      </Label>
    </Page>
  );
}
