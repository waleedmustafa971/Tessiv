import React, { useCallback, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type {
  AppTraffic,
  BlockerStatus,
  Routes,
  DnsAggregate,
  DnsQuery,
  NetworkStatus,
} from '../models';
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
import { formatBytes, formatRate, trafficRate } from '../core/security.cjs';

type Tab = 'lookups' | 'usage' | 'rules';
const ruledDomain = (status: NetworkStatus | null, domain: string) =>
  status?.rules.find(
    (r) => r.type === 'domain' && (domain === r.value || domain.endsWith(`.${r.value}`)),
  );

export default function Network() {
  const { act, colors, refresh, data, setting } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [blocker, setBlocker] = useState<BlockerStatus | null>(null);
  const [status, setStatus] = useState<NetworkStatus | null>(null);
  const [rates, setRates] = useState<{ down: number | null; up: number | null }>({ down: null, up: null });
  const previous = useRef<NetworkStatus['traffic'] | null>(null);
  const [tab, setTab] = useState<Tab>('lookups');
  const [confirmStart, setConfirmStart] = useState<'vpn' | 'blocker' | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState<DnsQuery | null>(null);
  const [history, setHistory] = useState<DnsAggregate[]>([]);
  const [usage, setUsage] = useState<AppTraffic | null>(null);
  const [days, setDays] = useState(1);
  const [domain, setDomain] = useState('');

  const poll = useCallback(async () => {
    try {
      const next: NetworkStatus = JSON.parse(await NativeSecurity.networkStatus());
      setRates({
        down: trafficRate(previous.current, next.traffic, 'rx'),
        up: trafficRate(previous.current, next.traffic, 'tx'),
      });
      previous.current = next.traffic;
      setStatus(next);
      setBlocker(JSON.parse(await NativeSecurity.blockerStatus()));
    } catch {
      setStatus(null);
    }
  }, []);
  const loadHistory = useCallback(async () => {
    const rows = await act(() => NativeSecurity.dnsActivity());
    if (rows) setHistory(JSON.parse(rows));
  }, [act]);
  const loadUsage = useCallback(
    async (span: number) => {
      const result = await act(() => NativeSecurity.appTraffic(span));
      if (result) setUsage(JSON.parse(result));
    },
    [act],
  );
  useFocusEffect(
    useCallback(() => {
      void poll();
      void loadHistory();
      const timer = setInterval(() => void poll(), 2000);
      return () => clearInterval(timer);
    }, [poll, loadHistory]),
  );

  const start = async () => {
    setConfirmStart(null);
    setBusy(true);
    const result = await act(() => NativeSecurity.startDnsMonitor());
    setNotice(result === 'denied' ? 'VPN permission was not granted, so the monitor did not start.' : null);
    setTimeout(() => void poll().then(refresh), 800);
    setBusy(false);
  };
  const stop = async () => {
    setBusy(true);
    await act(() => NativeSecurity.stopDnsMonitor());
    setTimeout(() => void poll().then(refresh), 500);
    setBusy(false);
  };
  const rule = async (target: string, enabled: boolean) => {
    await act(() => NativeSecurity.setNetworkRule(target, enabled));
    await poll();
  };
  const switchTab = (next: Tab) => {
    setTab(next);
    if (next === 'lookups') void loadHistory();
    if (next === 'usage') void loadUsage(days);
  };

  const running = status?.running ?? false;
  const topDomains = Object.values(
    history.reduce<Record<string, { domain: string; queries: number; blocked: number; apps: Set<string> }>>(
      (acc, row) => {
        const entry = (acc[row.domain] ??= { domain: row.domain, queries: 0, blocked: 0, apps: new Set() });
        entry.queries += row.queries;
        entry.blocked += row.blocked;
        entry.apps.add(row.app);
        return acc;
      },
      {},
    ),
  )
    .sort((a, b) => b.queries - a.queries)
    .slice(0, 20);
  const appRule = query?.packageName
    ? status?.rules.find((r) => r.type === 'app' && r.value === query.packageName)
    : undefined;
  const domainRule = query ? ruledDomain(status, query.domain) : undefined;

  return (
    <Page>
      <Label size={32} weight="500">
        Network
      </Label>
      <Surface style={{ padding: 24, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: running ? colors.accent : colors.secondary,
            }}
          />
          <Label muted size={12}>
            DNS MONITOR
          </Label>
        </View>
        <Label size={28} weight="500">
          {status ? (running ? 'Running' : 'Off') : 'Status unavailable'}
        </Label>
        <Label muted size={14}>
          {running
            ? `${status!.queries} lookups · ${status!.blocked} refused · ${status!.failed} failed since ${new Date(status!.startedAt).toLocaleTimeString()}`
            : 'A local VPN that only routes DNS. Tessiv sees which hostnames apps look up and refuses those you block. All other traffic is untouched.'}
        </Label>
        {running ? (
          <Label muted size={12}>
            {status?.upstream
              ? `Forwarding to your network's resolver: ${status.upstream}`
              : 'No resolver found on the current network. Lookups will fail until one is available.'}
          </Label>
        ) : null}
        <Button
          title={busy ? 'Working…' : running ? 'Stop DNS monitor' : 'Start DNS monitor'}
          secondary={running}
          disabled={busy || !status}
          onPress={() => {
            if (running) void stop();
            else if (blocker?.running) setConfirmStart('blocker');
            else if (status?.otherVpn) setConfirmStart('vpn');
            else void start();
          }}
        />
      </Surface>
      {notice ? <SecurityAlert title="Monitor not started" detail={notice} /> : null}
      <Surface style={{ padding: 20, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: blocker?.running ? colors.accent : colors.secondary }} />
          <Label muted size={12}>
            INTERNET BLOCKER
          </Label>
        </View>
        <Label size={14}>
          {blocker?.running
            ? `Blocking ${blocker.blocked.length} app${blocker.blocked.length === 1 ? '' : 's'}. The DNS monitor can't run meanwhile.`
            : 'Switch off internet for the apps you choose. A separate mode from the DNS monitor.'}
        </Label>
        <Button secondary title={blocker?.running ? 'Manage blocked apps' : 'Block internet for apps'} onPress={() => nav.navigate('Blocker')} />
      </Surface>
      {status?.lastError && !running ? (
        <SecurityAlert title="Last start failed" detail={status.lastError} />
      ) : null}
      {status?.privateDnsStrict ? (
        <SecurityAlert
          title="Private DNS bypasses the monitor"
          detail={`Private DNS is set to ${status.privateDnsStrict}. Android sends lookups straight to that provider over encrypted DNS, so the monitor sees nothing and can't enforce rules. Set Private DNS to Automatic or Off to use it.`}
        />
      ) : null}
      {running && status && status.recent.length >= 5 && status.recent.filter((q) => q.uid === 1051).length / status.recent.length > 0.8 ? (
        <SecurityAlert
          tone="neutral"
          title="Apps can't be identified on this phone"
          detail="Here Android's own DNS resolver makes lookups on apps' behalf, so they appear under the system resolver. Hostnames and rules still work; per-app rules cannot match these lookups."
        />
      ) : null}
      {running && status && !status.attribution ? (
        <SecurityAlert
          tone="neutral"
          title="App attribution unavailable"
          detail="Android 10 or later is required to identify which app made a lookup."
        />
      ) : null}

      <SectionHeader
        title="Live traffic"
        detail="Whole device, all apps and networks, from Android's counters."
      />
      <View style={{ flexDirection: 'row', gap: 24 }}>
        <View style={{ flex: 1 }}>
          <Label size={23}>{formatRate(rates.down)}</Label>
          <Label muted size={12}>
            Download
          </Label>
        </View>
        <View style={{ flex: 1 }}>
          <Label size={23}>{formatRate(rates.up)}</Label>
          <Label muted size={12}>
            Upload
          </Label>
        </View>
      </View>
      <Label muted size={12}>
        Since boot: {status?.traffic.rx != null ? formatBytes(status.traffic.rx) : 'unavailable'} down ·{' '}
        {status?.traffic.tx != null ? formatBytes(status.traffic.tx) : 'unavailable'} up
        {status?.traffic.mobileRx != null && status.traffic.mobileTx != null
          ? ` · ${formatBytes(status.traffic.mobileRx + status.traffic.mobileTx)} on mobile data`
          : ''}
      </Label>

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Lookups" selected={tab === 'lookups'} onPress={() => switchTab('lookups')} />
        <Chip label="Data by app" selected={tab === 'usage'} onPress={() => switchTab('usage')} />
        <Chip label={`Rules · ${status?.rules.length ?? 0}`} selected={tab === 'rules'} onPress={() => switchTab('rules')} />
      </View>

      {tab === 'lookups' ? (
        <View style={{ gap: 12 }}>
          {status?.recent.length ? (
            <Surface>
              {status.recent.slice(0, 50).map((q, i) => (
                <Pressable
                  key={`${q.time}-${q.domain}-${i}`}
                  accessibilityRole="button"
                  onPress={() => setQuery(q)}
                  style={{ padding: 14, gap: 3, borderBottomWidth: 0.5, borderBottomColor: colors.divider }}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Label weight="500" size={14} style={{ flex: 1 }}>
                      {q.domain}
                    </Label>
                    <Label
                      size={12}
                      style={{ color: q.action === 'blocked' ? colors.warning : q.action === 'failed' ? colors.danger : colors.secondary }}
                    >
                      {q.action === 'blocked' ? 'Refused' : q.action === 'failed' ? 'Failed' : q.type}
                    </Label>
                  </View>
                  <Label muted size={12}>
                    {q.app} · {new Date(q.time).toLocaleTimeString()}
                  </Label>
                </Pressable>
              ))}
            </Surface>
          ) : (
            <EmptyState
              title={running ? 'Waiting for lookups' : 'No live lookups'}
              detail={running ? 'Lookups appear here as apps make them. Cached answers are not looked up again.' : 'Start the DNS monitor to see which hostnames apps look up.'}
            />
          )}
          <SectionHeader title="Most looked-up hostnames" detail="From retained history across all apps." />
          {topDomains.length ? (
            <Surface>
              {topDomains.map((d) => (
                <SettingsRow
                  key={d.domain}
                  title={d.domain}
                  detail={`${d.apps.size} app${d.apps.size === 1 ? '' : 's'}${d.blocked ? ` · ${d.blocked} refused` : ''}`}
                  value={`${d.queries}`}
                />
              ))}
            </Surface>
          ) : (
            <Button secondary title="Load history" onPress={() => void loadHistory()} />
          )}
        </View>
      ) : null}

      {tab === 'usage' ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[1, 7].map((d) => (
              <Chip
                key={d}
                label={d === 1 ? 'Today' : 'Last 7 days'}
                selected={days === d}
                onPress={() => {
                  setDays(d);
                  void loadUsage(d);
                }}
              />
            ))}
          </View>
          {!usage ? (
            <Label muted>Loading Android's data usage records…</Label>
          ) : !usage.available ? (
            <EmptyState
              title="Usage access needed"
              detail="Android keeps per-app data totals. Allow Tessiv in Usage access to read them. Nothing leaves your device."
              action={
                <Button
                  title="Open Usage access settings"
                  onPress={() => {
                    void act(() => NativeSecurity.openSettings('usage'));
                  }}
                />
              }
            />
          ) : usage.apps.length ? (
            <Surface>
              {usage.apps.slice(0, 40).map((a) => (
                <SettingsRow
                  key={a.uid}
                  title={a.app}
                  detail={`Wi-Fi ${formatBytes(a.wifiRx + a.wifiTx)} · Mobile ${formatBytes(a.mobileRx + a.mobileTx)} · Uploaded ${formatBytes(a.wifiTx + a.mobileTx)}`}
                  value={formatBytes(a.total)}
                />
              ))}
            </Surface>
          ) : (
            <EmptyState title="No data recorded" detail="Android has no per-app usage for this period yet." />
          )}
          {usage?.available ? (
            <Label muted size={12}>
              Android records usage in two-hour blocks, so totals can lag behind
              live traffic.
              {usage.unavailableTypes.length ? ` Unavailable: ${usage.unavailableTypes.join(', ')}.` : ''}
            </Label>
          ) : null}
        </View>
      ) : null}

      {tab === 'rules' ? (
        <View style={{ gap: 12 }}>
          <Label muted size={13}>
            Refused lookups get a "no such domain" answer. A domain rule also
            covers its subdomains. Rules apply while the monitor runs.
          </Label>
          <Surface>
            <SettingsRow
              title="Refuse known stalkerware servers"
              detail="Domains listed in Tessiv's signed indicator pack. Lookups are refused and noted in Activity."
              switchValue={data.settings.blockKnownThreats !== 'false'}
              onSwitch={(v) => void setting('blockKnownThreats', v ? 'true' : 'false')}
            />
          </Surface>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={domain}
              onChangeText={setDomain}
              placeholder="tracker.example.com"
              placeholderTextColor={colors.secondary}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="Domain to refuse"
              style={{
                flex: 1,
                minHeight: 48,
                borderWidth: 1,
                borderColor: colors.divider,
                borderRadius: 10,
                paddingHorizontal: 14,
                color: colors.text,
                backgroundColor: colors.surface,
              }}
            />
            <View style={{ width: 96 }}>
              <Button
                title="Refuse"
                disabled={!domain.trim()}
                onPress={() => {
                  void rule(`domain:${domain.trim()}`, true).then(() => setDomain(''));
                }}
              />
            </View>
          </View>
          {status?.rules.length ? (
            <Surface>
              {status.rules.map((r) => (
                <SettingsRow
                  key={r.target}
                  title={r.type === 'app' ? r.label : r.value}
                  detail={r.type === 'app' ? 'All lookups from this app' : 'Domain and subdomains'}
                  value="Remove"
                  onPress={() => void rule(r.target, false)}
                />
              ))}
            </Surface>
          ) : (
            <EmptyState title="No rules" detail="Add a domain above, or tap a lookup to refuse it." />
          )}
        </View>
      ) : null}

      <SectionHeader title="What this covers" />
      <Label muted size={13}>
        The monitor covers lookups made through Android's resolver. Apps with
        their own encrypted DNS (DNS over HTTPS), and connections to hard-coded
        addresses, bypass it. Tessiv reads hostnames only, never packet contents,
        and never intercepts encrypted connections.
      </Label>
      <Button
        secondary
        title="Open Android VPN settings"
        onPress={() => {
          void act(() => NativeSecurity.openSettings('vpn'));
        }}
      />

      <ConfirmationSheet
        visible={confirmStart === 'blocker'}
        title="Stop the internet blocker?"
        detail="Android allows one VPN at a time. Starting the DNS monitor turns the internet blocker off, so blocked apps can use the internet again."
        confirmTitle="Stop blocking and start"
        onClose={() => setConfirmStart(null)}
        onConfirm={() => void start()}
      />
      <ConfirmationSheet
        visible={confirmStart === 'vpn'}
        title="Replace the active VPN?"
        detail="Another app's VPN is running. Android allows one VPN at a time, so starting the DNS monitor will disconnect it."
        confirmTitle="Disconnect it and start"
        onClose={() => setConfirmStart(null)}
        onConfirm={() => void start()}
      />
      <ConfirmationSheet
        visible={query !== null}
        title={query?.domain ?? ''}
        detail={
          query
            ? `${query.app} · ${query.type} · ${new Date(query.time).toLocaleString()}${query.addresses.length ? `\nAnswered: ${query.addresses.join(', ')}` : ''}${query.rule ? `\nRefused by rule ${query.rule}` : ''}`
            : ''
        }
        confirmTitle={domainRule ? `Allow ${domainRule.value} again` : 'Refuse this domain'}
        onClose={() => setQuery(null)}
        onConfirm={() => {
          if (query) void rule(domainRule ? domainRule.target : `domain:${query.domain}`, !domainRule);
          setQuery(null);
        }}
      >
        {query?.packageName ? (
          <Button
            secondary
            title={appRule ? `Allow lookups from ${query.app}` : `Refuse all lookups from ${query.app}`}
            onPress={() => {
              void rule(`app:${query.packageName}`, !appRule);
              setQuery(null);
            }}
          />
        ) : null}
      </ConfirmationSheet>
    </Page>
  );
}
