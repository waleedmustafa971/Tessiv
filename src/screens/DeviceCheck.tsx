import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { IntegrityCheck } from '../models';
import {
  Button,
  CheckStatus,
  Label,
  Page,
  SectionHeader,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { accessState, integritySummary } from '../core/security.cjs';

const GROUPS: { title: string; detail: string; ids: string[] }[] = [
  {
    title: 'Lock and encryption',
    detail: 'Protects your data if the phone is lost or taken.',
    ids: ['screen_lock', 'encryption', 'biometric'],
  },
  {
    title: 'System integrity',
    detail: 'Whether the operating system is the one your manufacturer signed, and how current it is.',
    ids: ['verified_boot', 'security_patch', 'patch_consistency', 'build', 'root', 'play_protect'],
  },
  {
    title: 'Debugging access',
    detail: 'Developer features that let a connected computer control the device.',
    ids: ['developer_options', 'usb_debugging', 'wireless_debugging'],
  },
  {
    title: 'Network trust',
    detail: 'Settings that decide who can see or redirect your traffic.',
    ids: ['user_ca', 'proxy', 'vpn', 'private_dns'],
  },
];

function CheckRow({ check }: { check: IntegrityCheck }) {
  const { colors, act } = useSecurity();
  return (
    <View
      style={{
        padding: 16,
        gap: 6,
        borderBottomWidth: 0.5,
        borderBottomColor: colors.divider,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Label weight="500" style={{ flex: 1 }}>
          {check.title}
        </Label>
        <CheckStatus status={check.status} />
      </View>
      <Label size={14}>{check.value}</Label>
      <Label muted size={13}>
        {check.detail}
      </Label>
      {check.action ? (
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open Android settings for ${check.title}`}
          hitSlop={8}
          onPress={() => {
            void act(() => NativeSecurity.openSettings(check.action!));
          }}
          style={{ paddingTop: 4, alignSelf: 'flex-start' }}
        >
          <Label size={13} weight="500" style={{ color: colors.accent }}>
            Open settings ›
          </Label>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function DeviceCheck() {
  const { data, checking, checkDevice } = useSecurity();
  const result = data.integrity;
  useEffect(() => {
    // Checks are cheap after the first attestation each boot; refresh if the last result is older than ten minutes.
    if (!result || Date.now() - result.time > 10 * 60 * 1000) void checkDevice();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const summary = integritySummary(result);
  const installers = data.apps.filter(
    (a) => !a.system && accessState(a, 'install_apps') === 'allowed',
  );
  const byId = new Map((result?.checks ?? []).map((c) => [c.id, c]));
  return (
    <Page>
      <View style={{ gap: 4 }}>
        <Label size={30} weight="500">
          Device check
        </Label>
        <Label muted size={13}>
          {result
            ? `Checked ${new Date(result.time).toLocaleString()}`
            : 'Reading device security settings…'}
        </Label>
      </View>
      {result ? (
        <Surface>
          <View style={{ padding: 20, flexDirection: 'row', gap: 16 }}>
            {(
              [
                ['review', 'To review'],
                ['ok', 'As expected'],
                ['unavailable', 'Unavailable'],
              ] as const
            ).map(([key, label]) => (
              <View key={key} style={{ flex: 1, gap: 4 }}>
                <Label size={28}>{summary[key]}</Label>
                <Label muted size={12}>
                  {label}
                </Label>
              </View>
            ))}
          </View>
        </Surface>
      ) : null}
      <Button
        title={checking ? 'Checking…' : 'Check again'}
        disabled={checking}
        onPress={() => {
          void checkDevice();
        }}
      />
      {GROUPS.map((group) => {
        const checks = group.ids
          .map((id) => byId.get(id))
          .filter((c): c is IntegrityCheck => Boolean(c));
        if (!checks.length) return null;
        return (
          <View key={group.title} style={{ gap: 12 }}>
            <SectionHeader title={group.title} detail={group.detail} />
            <Surface>
              {checks.map((c) => (
                <CheckRow key={c.id} check={c} />
              ))}
            </Surface>
          </View>
        );
      })}
      <SectionHeader
        title="Apps that can install apps"
        detail="Allowed to install other apps, outside of system components. Comes from your latest application scan."
      />
      <Surface>
        {data.apps.length === 0 ? (
          <SettingsRow title="Run an application scan first" />
        ) : !data.apps.some((a) => Array.isArray(a.special)) ? (
          <SettingsRow
            title="Rescan to read special access"
            detail="Your saved scan was made by an earlier version of Tessiv."
          />
        ) : installers.length ? (
          installers.map((a) => (
            <SettingsRow key={a.packageName} title={a.name} detail={a.packageName} />
          ))
        ) : (
          <SettingsRow title="None" detail="No user-installed app is allowed to install other apps." />
        )}
      </Surface>
      <Label muted size={12}>
        Checks use public Android APIs and, for boot state, a hardware key
        attestation verified against Google's published roots. Unavailable
        means Android did not give a reliable answer, not that everything is
        fine. No result here certifies the device as secure.
      </Label>
    </Page>
  );
}
