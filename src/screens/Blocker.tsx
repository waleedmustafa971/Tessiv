import React, { useCallback, useMemo, useState } from 'react';
import { TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { BlockerStatus, NetworkStatus } from '../models';
import {
  Button,
  Chip,
  ConfirmationSheet,
  EmptyState,
  Label,
  Page,
  SectionHeader,
  SecurityAlert,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';

const SELF = 'dev.tessiv.security';

export default function Blocker() {
  const { act, colors, data, scan, scanning } = useSecurity();
  const [status, setStatus] = useState<BlockerStatus | null>(null);
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  const [search, setSearch] = useState('');
  const [system, setSystem] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'dns' | 'vpn' | null>(null);

  const poll = useCallback(async () => {
    try {
      const [b, n] = await Promise.all([NativeSecurity.blockerStatus(), NativeSecurity.networkStatus()]);
      setStatus(JSON.parse(b));
      setNetwork(JSON.parse(n));
    } catch {
      setStatus(null);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void poll();
      const timer = setInterval(() => void poll(), 2000);
      return () => clearInterval(timer);
    }, [poll]),
  );

  const selection = useMemo(() => new Set(status?.selection ?? []), [status?.selection]);
  const running = status?.running ?? false;
  const apps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.apps
      .filter((a) => a.packageName !== SELF)
      .filter((a) => system || !a.system || selection.has(a.packageName))
      .filter((a) => !q || a.name.toLowerCase().includes(q) || a.packageName.toLowerCase().includes(q))
      .sort((a, b) => Number(selection.has(b.packageName)) - Number(selection.has(a.packageName)) || a.name.localeCompare(b.name));
  }, [data.apps, search, system, selection]);

  const toggle = async (pkg: string, on: boolean) => {
    const next = new Set(selection);
    if (on) next.add(pkg);
    else next.delete(pkg);
    if (running && next.size === 0) setNotice('The last blocked app was removed, so the blocker turned off.');
    const result = await act(() => NativeSecurity.setBlockedApps([...next].join(',')));
    if (result) setStatus(JSON.parse(result));
  };

  const start = async () => {
    setConfirm(null);
    setBusy(true);
    setNotice(null);
    const raw = await act(() => NativeSecurity.startBlocker());
    if (raw) {
      const result: { result: string; message: string | null } = JSON.parse(raw);
      if (result.result === 'denied') setNotice('VPN permission was not granted, so nothing is blocked.');
      else if (result.result !== 'started') setNotice(result.message ?? 'The blocker did not start, so nothing is blocked.');
    }
    await poll();
    setBusy(false);
  };
  const stop = async () => {
    setBusy(true);
    const raw = await act(() => NativeSecurity.stopBlocker());
    if (raw && JSON.parse(raw).resumedDns) setNotice('Blocking stopped. The DNS monitor is running again.');
    await poll();
    setBusy(false);
  };

  const label = (pkg: string) => status?.labels[pkg] ?? data.apps.find((a) => a.packageName === pkg)?.name ?? pkg;
  const unexpected = status && !running && status.wanted && status.lastStop && !status.lastStop.expected;

  return (
    <Page>
      <Surface style={{ padding: 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: running ? colors.accent : colors.secondary }} />
          <Label muted size={12}>
            INTERNET BLOCKER
          </Label>
        </View>
        <Label size={28} weight="500">
          {status ? (running ? 'Blocking' : 'Off') : 'Status unavailable'}
        </Label>
        <Label muted size={14}>
          {running
            ? `${status!.blocked.length} app${status!.blocked.length === 1 ? '' : 's'} without internet · ${status!.attempts} connection attempts dropped since ${new Date(status!.startedAt).toLocaleTimeString()}`
            : 'Choose apps below. While the blocker runs they have no internet. Other apps, and Tessiv, are not affected.'}
        </Label>
        <Button
          title={busy ? 'Working…' : running ? 'Stop blocking' : selection.size ? `Block ${selection.size} app${selection.size === 1 ? '' : 's'}` : 'Block apps'}
          secondary={running}
          disabled={busy || !status || (!running && selection.size === 0)}
          onPress={() => {
            if (running) void stop();
            else if (network?.running) setConfirm('dns');
            else if (network?.otherVpn) setConfirm('vpn');
            else void start();
          }}
        />
      </Surface>
      {notice ? <SecurityAlert title="Internet blocker" detail={notice} /> : null}
      {unexpected ? (
        <SecurityAlert tone="danger" title="Blocking has stopped" detail={`${status!.lastStop!.reason} Start it again to block the chosen apps.`} />
      ) : null}
      {status?.lastError && !running ? <SecurityAlert title="Last start failed" detail={status.lastError} /> : null}
      {running && status!.skipped.length ? (
        <SecurityAlert
          tone="neutral"
          title="Some chosen apps are not blocked"
          detail={`${status!.skipped.map(label).join(', ')} could not be blocked because ${status!.skipped.length === 1 ? 'it is' : 'they are'} no longer installed.`}
        />
      ) : null}
      {running && network && !network.running ? (
        <Label muted size={12}>
          The DNS monitor can't run while the blocker does. Android allows one VPN at a time.
        </Label>
      ) : null}

      {running && status!.perApp.length ? (
        <View style={{ gap: 8 }}>
          <SectionHeader title="Dropped attempts by app" detail="Each try to connect counts, including automatic retries." />
          <Surface>
            {status!.perApp.map((a) => (
              <SettingsRow key={a.uid} title={a.app} value={`${a.attempts}`} />
            ))}
          </Surface>
        </View>
      ) : null}

      <SectionHeader title="Apps to block" detail={`${selection.size} chosen. Changes apply at once while the blocker runs.`} />
      {data.apps.length ? (
        <>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search apps"
            placeholderTextColor={colors.secondary}
            autoCorrect={false}
            accessibilityLabel="Search apps"
            style={{
              minHeight: 48,
              borderWidth: 1,
              borderColor: colors.divider,
              borderRadius: 10,
              paddingHorizontal: 14,
              color: colors.text,
              backgroundColor: colors.surface,
            }}
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Show system apps" selected={system} onPress={() => setSystem((v) => !v)} />
          </View>
          <Surface>
            {apps.slice(0, 200).map((a) => (
              <SettingsRow
                key={a.packageName}
                title={a.name}
                detail={a.system ? `${a.packageName} · system app` : a.packageName}
                switchValue={selection.has(a.packageName)}
                onSwitch={(v) => void toggle(a.packageName, v)}
              />
            ))}
          </Surface>
          {apps.length > 200 ? (
            <Label muted size={12}>
              Showing 200 of {apps.length}. Search to find others.
            </Label>
          ) : null}
        </>
      ) : (
        <EmptyState
          title="Scan applications first"
          detail="Tessiv lists the apps from its last application scan."
          action={<Button title={scanning ? 'Scanning…' : 'Scan Applications'} disabled={scanning} onPress={() => void scan()} />}
        />
      )}

      <SectionHeader title="What this covers" />
      <Label muted size={13}>
        Blocked apps lose all internet over Wi-Fi and mobile data, IPv4 and IPv6, including their logins, sync and
        local network access. Work some apps hand to Android or other apps, such as downloads by the system download
        manager or push messages delivered by Google Play services, is not blocked. Apps that share an identity with
        another app are blocked together. Blocking ends if the blocker stops, another VPN starts, or the phone restarts;
        Tessiv shows when that happens.
      </Label>

      <ConfirmationSheet
        visible={confirm === 'dns'}
        title="Pause the DNS monitor?"
        detail="Android allows one VPN at a time, so the DNS monitor pauses while apps are blocked. It starts again when you stop the blocker in Tessiv."
        confirmTitle="Pause it and block"
        onClose={() => setConfirm(null)}
        onConfirm={() => void start()}
      />
      <ConfirmationSheet
        visible={confirm === 'vpn'}
        title="Replace the active VPN?"
        detail="Another app's VPN is running. Android allows one VPN at a time, so starting the blocker will disconnect it."
        confirmTitle="Disconnect it and block"
        onClose={() => setConfirm(null)}
        onConfirm={() => void start()}
      />
    </Page>
  );
}
