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
  ScreenTitle,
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
      <ScreenTitle title="Internet" detail="See what your apps connect to, and block what you choose." />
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
            WEBSITE WATCH
          </Label>
        </View>
        <Label size={28} weight="500">
          {status ? (running ? 'Running' : 'Off') : 'Status unavailable'}
        </Label>
        <Label muted size={14}>
          {running
            ? `${status!.queries} website requests · ${status!.blocked} blocked · ${status!.failed} failed since ${new Date(status!.startedAt).toLocaleTimeString()}`
            : 'See which websites your apps try to reach, and block the ones you choose and known spyware servers. Your apps keep working normally. It uses Android\'s VPN feature, but nothing leaves your phone.'}
        </Label>
        {running ? (
          <Label muted size={12}>
            {status?.upstream
              ? `Using your network's normal address book (${status.upstream}).`
              : 'Your current network gave no address book, so websites may not load until it does.'}
          </Label>
        ) : null}
        <Button
          title={busy ? 'Working…' : running ? 'Stop website watch' : 'Start website watch'}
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
      {notice ? <SecurityAlert title="Website watch did not start" detail={notice} /> : null}
      <Surface style={{ padding: 20, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: blocker?.running ? colors.accent : colors.secondary }} />
          <Label muted size={12}>
            INTERNET BLOCKER
          </Label>
        </View>
        <Label size={14}>
          {blocker?.running
            ? `Blocking ${blocker.blocked.length} app${blocker.blocked.length === 1 ? '' : 's'}. Website watch can't run at the same time.`
            : "Switch off internet for the apps you choose. It can't run at the same time as website watch."}
        </Label>
        <Button secondary title={blocker?.running ? 'Manage blocked apps' : 'Block internet for apps'} onPress={() => nav.navigate('Blocker')} />
      </Surface>
      {status?.lastError && !running ? (
        <SecurityAlert title="Website watch could not start last time" detail={status.lastError} />
      ) : null}
      {status?.privateDnsStrict ? (
        <SecurityAlert
          title="A phone setting hides websites from Tessiv"
          detail={`Your phone sends website names straight to ${status.privateDnsStrict} ("Private DNS"), so website watch sees nothing and can't block anything. To use website watch, set Private DNS to Automatic or Off in Settings.`}
        />
      ) : null}
      {running && status && status.recent.length >= 5 && status.recent.filter((q) => q.uid === 1051).length / status.recent.length > 0.8 ? (
        <SecurityAlert
          tone="neutral"
          title="This phone hides which app made each request"
          detail="Android asks for websites on the apps' behalf here, so they show as Android. Website names and blocking still work, but blocking a whole app can't."
        />
      ) : null}
      {running && status && !status.attribution ? (
        <SecurityAlert
          tone="neutral"
          title="Can't tell which app asked"
          detail="Android 10 or newer is needed to see which app asked for a website."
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
        <Chip label="Websites" selected={tab === 'lookups'} onPress={() => switchTab('lookups')} />
        <Chip label="Data by app" selected={tab === 'usage'} onPress={() => switchTab('usage')} />
        <Chip label={`Blocked · ${status?.rules.length ?? 0}`} selected={tab === 'rules'} onPress={() => switchTab('rules')} />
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
                      {q.action === 'blocked' ? 'Blocked' : q.action === 'failed' ? "Didn't load" : ''}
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
              title={running ? 'Waiting for website requests' : 'Website watch is off'}
              detail={running ? 'Websites show here as apps ask for them. Ones the phone remembers are not asked for again.' : 'Start website watch to see which websites your apps try to reach.'}
            />
          )}
          <SectionHeader title="Most requested websites" detail="From the history kept on this phone, all apps together." />
          {topDomains.length ? (
            <Surface>
              {topDomains.map((d) => (
                <SettingsRow
                  key={d.domain}
                  title={d.domain}
                  detail={`${d.apps.size} app${d.apps.size === 1 ? '' : 's'}${d.blocked ? ` · ${d.blocked} blocked` : ''}`}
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
            <Label muted>Reading Android's data records…</Label>
          ) : !usage.available ? (
            <EmptyState
              title="Tessiv needs permission to see data use"
              detail="Android counts how much data each app uses. Allow Tessiv under Usage access to show it here. Nothing leaves your phone."
              action={
                <Button
                  title="Open Usage access"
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
            <EmptyState title="No data use yet" detail="Android hasn't recorded data use by app for this period." />
          )}
          {usage?.available ? (
            <Label muted size={12}>
              Android adds up data use every two hours, so these totals can be a
              little behind.
              {usage.unavailableTypes.length ? ` Unavailable: ${usage.unavailableTypes.join(', ')}.` : ''}
            </Label>
          ) : null}
        </View>
      ) : null}

      {tab === 'rules' ? (
        <View style={{ gap: 12 }}>
          <Label muted size={13}>
            Blocked websites simply won't load. Blocking a website also blocks
            its sub-sites. Blocking works while website watch is on.
          </Label>
          <Surface>
            <SettingsRow
              title="Block known spyware servers"
              detail="Servers that known stalkerware and advanced spyware report to, from Tessiv's checked list. Blocks are noted in Activity."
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
              accessibilityLabel="Website to block"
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
                title="Block"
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
                  detail={r.type === 'app' ? 'Every website this app asks for' : 'This website and its sub-sites'}
                  value="Remove"
                  onPress={() => void rule(r.target, false)}
                />
              ))}
            </Surface>
          ) : (
            <EmptyState title="Nothing blocked yet" detail="Type a website above, or tap a website in the list to block it." />
          )}
        </View>
      ) : null}

      <SectionHeader title="What this covers" />
      <Label muted size={13}>
        Website watch sees the website names apps ask Android for. Some apps
        look websites up in their own private way, and those slip past it.
        Tessiv sees only website names, never what you read, type or send, and
        never opens your private connections.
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
        detail="Only one of them can run at a time. Starting website watch turns the internet blocker off, so blocked apps can use the internet again."
        confirmTitle="Stop blocking and start"
        onClose={() => setConfirmStart(null)}
        onConfirm={() => void start()}
      />
      <ConfirmationSheet
        visible={confirmStart === 'vpn'}
        title="Replace the active VPN?"
        detail="Another app's VPN is running. Android allows one at a time, so starting website watch will switch it off."
        confirmTitle="Disconnect it and start"
        onClose={() => setConfirmStart(null)}
        onConfirm={() => void start()}
      />
      <ConfirmationSheet
        visible={query !== null}
        title={query?.domain ?? ''}
        detail={
          query
            ? `${query.app} · ${new Date(query.time).toLocaleString()}${query.addresses.length ? `\nReached: ${query.addresses.join(', ')}` : ''}${query.rule ? `\n${query.rule.startsWith('threat:') ? `Blocked as a server of ${query.rule.slice(7)}` : 'Blocked by you'}` : ''}`
            : ''
        }
        confirmTitle={domainRule ? `Unblock ${domainRule.value}` : 'Block this website'}
        onClose={() => setQuery(null)}
        onConfirm={() => {
          if (query) void rule(domainRule ? domainRule.target : `domain:${query.domain}`, !domainRule);
          setQuery(null);
        }}
      >
        {query?.packageName ? (
          <Button
            secondary
            title={appRule ? `Unblock ${query.app}` : `Block every website for ${query.app}`}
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
