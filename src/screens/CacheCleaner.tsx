import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { AutoCleanStatus, CacheApp, CacheClearResult, CacheScan } from '../models';
import {
  AppIcon,
  Button,
  ConfirmationSheet,
  EmptyState,
  Icon,
  Label,
  LoadingState,
  Page,
  ProgressBar,
  SectionHeader,
  SecurityAlert,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { cachePlan, formatBytes, parseKeep, serializeKeep } from '../core/security.cjs';

type Guided = { queue: CacheApp[]; index: number; freed: number; opened: boolean };
/** Why the automatic cleaner can't start: never turned on, or turned on but no longer run by Android. */
type Setup = 'off' | 'stalled';
// Observed on HyperOS: about four seconds per app, including the measurement afterwards.
const SECONDS_PER_APP = 4;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function Checkbox({ checked }: { checked: boolean }) {
  const { colors } = useSecurity();
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 8,
        borderWidth: 2,
        borderColor: checked ? colors.accent : colors.divider,
        backgroundColor: checked ? colors.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Icon name="check" size={15} color={colors.surface} /> : null}
    </View>
  );
}

export default function CacheCleaner() {
  const { act, colors, refresh, data, setting } = useSecurity();
  const [scan, setScan] = useState<CacheScan | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [explain, setExplain] = useState(false);
  const [outcome, setOutcome] = useState<CacheClearResult | null>(null);
  const [guided, setGuided] = useState<Guided | null>(null);
  const [guidedDone, setGuidedDone] = useState<{ apps: number; freed: number } | null>(null);
  const [auto, setAuto] = useState<AutoCleanStatus | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);
  // Ticks apply at once and are saved in the background, so quick taps on several apps never overwrite each other.
  const [keepDraft, setKeepDraft] = useState<string[] | null>(null);
  const keep = keepDraft ?? parseKeep(data.settings.cacheKeep);
  // Apps waiting for the cleaner service to be turned on; cleaning starts automatically on return.
  const autoPending = useRef<CacheApp[] | null>(null);
  // Set when the user leaves to grant All files access, so the quick clean continues automatically on return.
  const resume = useRef(false);
  const guidedRef = useRef<Guided | null>(null);
  guidedRef.current = guided;

  // Returning from settings while a measurement runs reuses it instead of queuing another full pass.
  const inFlight = useRef<Promise<CacheScan | null> | null>(null);
  const measure = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    setScanning(true);
    inFlight.current = act(() => NativeSecurity.cacheScan()).then((result) => {
      const next: CacheScan | null = result ? JSON.parse(result) : null;
      if (next) setScan(next);
      setScanning(false);
      inFlight.current = null;
      return next;
    });
    return inFlight.current;
  }, [act]);

  const openApp = useCallback((pkg: string) => act(() => NativeSecurity.openSettings(`app:${pkg}`)), [act]);

  const startGuided = useCallback(
    (queue: CacheApp[]) => {
      if (!queue.length) return;
      setOutcome(null);
      setGuidedDone(null);
      setGuided({ queue, index: 0, freed: 0, opened: true });
      void openApp(queue[0].packageName);
    },
    [openApp],
  );

  /** Called each time the user comes back from an app's settings page during a guided clean. */
  const advanceGuided = useCallback(async () => {
    const session = guidedRef.current;
    if (!session) return;
    const current = session.queue[session.index];
    const raw = await act(() => NativeSecurity.appCache(current.packageName));
    const after: number | null = raw ? JSON.parse(raw).cache : null;
    const freed = session.freed + (after !== null ? Math.max(0, current.cache - after) : 0);
    const index = session.index + 1;
    if (index >= session.queue.length) {
      setGuided(null);
      setGuidedDone({ apps: session.queue.length, freed });
      await measure();
      await refresh();
      return;
    }
    setGuided({ ...session, index, freed, opened: true });
    setTimeout(() => void openApp(session.queue[index].packageName), 500);
  }, [act, measure, openApp, refresh]);

  const pollAuto = useCallback(async () => {
    const raw = await act(() => NativeSecurity.autoCleanStatus());
    if (!raw) return null;
    const status: AutoCleanStatus = JSON.parse(raw);
    setAuto(status);
    return status;
  }, [act]);

  const startAuto = useCallback(
    async (queue: CacheApp[]) => {
      if (!queue.length) return;
      setOutcome(null);
      setGuidedDone(null);
      const raw = await act(() => NativeSecurity.autoClean(JSON.stringify(queue.map((a) => a.packageName))));
      const result: string | undefined = raw ? JSON.parse(raw).result : undefined;
      if (result === 'needs_accessibility' || result === 'needs_restart') {
        autoPending.current = queue;
        setSetup(result === 'needs_restart' ? 'stalled' : 'off');
      } else if (result === 'started' || result === 'running') {
        autoPending.current = null;
        setSetup(null);
        void pollAuto();
      }
    },
    [act, pollAuto],
  );

  // While a clean runs, follow its progress; when it ends, measure again so the totals are real.
  useEffect(() => {
    if (!auto?.running) return;
    const timer = setInterval(() => {
      void pollAuto().then((next) => {
        if (next && !next.running) {
          void measure();
          void refresh();
        }
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [auto?.running, pollAuto, measure, refresh]);

  /** Android's own clean-all dialog. Quick, but Android decides what to remove and usually leaves most cache. */
  const quickClean = useCallback(async () => {
    setCleaning(true);
    const raw = await act(() => NativeSecurity.clearAppCache());
    const result: CacheClearResult | null = raw ? JSON.parse(raw) : null;
    setCleaning(false);
    if (!result) return;
    if (result.result === 'needs_permission') {
      setExplain(true);
      return;
    }
    setOutcome(result);
    if (result.result === 'cleared') {
      await measure();
      await refresh();
    }
  }, [act, measure, refresh]);

  /** Back from Accessibility settings: Android binds the service a moment after it is switched on, so wait for it. */
  const resumeAuto = useCallback(async () => {
    for (let attempt = 0; attempt < 8 && autoPending.current; attempt++) {
      const status = await pollAuto();
      if (status?.connected ?? status?.enabled) {
        const pending = autoPending.current;
        if (pending) void startAuto(pending);
        return;
      }
      // Still not running: say which of the two cases it is, so the instructions on screen stay true.
      if (status) setSetup(status.enabled ? 'stalled' : 'off');
      await wait(400);
    }
  }, [pollAuto, startAuto]);

  useEffect(() => {
    void measure();
    void pollAuto();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (autoPending.current) {
        void resumeAuto();
        return;
      }
      if (guidedRef.current) {
        void advanceGuided();
        return;
      }
      void pollAuto();
      // Returning from Android settings: the user may have just granted access.
      void measure().then((next) => {
        if (resume.current && next?.allFilesAccess) {
          resume.current = false;
          void quickClean();
        }
      });
    });
    return () => sub.remove();
  }, [measure, quickClean, advanceGuided, pollAuto, resumeAuto]);

  if (!scan)
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingState title="Measuring temporary files…" />
      </View>
    );

  if (!scan.usageAccess)
    return (
      <Page>
        <EmptyState
          title="One permission first"
          detail="To see how much space each app's temporary files take, Android needs you to allow Tessiv under Usage access. Turn Tessiv on in the list that opens, then come back. Nothing leaves your phone."
          action={
            <Button
              title="Allow Usage access"
              onPress={() => {
                void act(() => NativeSecurity.openSettings('usage'));
              }}
            />
          }
        />
      </Page>
    );

  const apps = scan.apps ?? [];
  const total = scan.total ?? 0;
  const plan = cachePlan(apps, keep);
  const setKeep = (next: string[]) => {
    setKeepDraft(next);
    void setting('cacheKeep', serializeKeep(next));
  };
  const toggle = (pkg: string) => setKeep(keep.includes(pkg) ? keep.filter((p) => p !== pkg) : [...keep, pkg]);
  const busy = cleaning || guided !== null || auto?.running === true;
  const count = plan.selected.length;
  const minutes = Math.max(1, Math.round((count * SECONDS_PER_APP) / 60));
  const cleanTitle = count ? `Clean ${count} app${count === 1 ? '' : 's'} · ${formatBytes(plan.bytes)}` : 'Choose apps to clean';
  const closeSetup = () => {
    autoPending.current = null;
    setSetup(null);
  };
  const stalled = !busy && !setup && auto?.state === 'stalled';

  return (
    <Page>
      <Surface style={{ padding: 22, gap: 6, alignItems: 'center' }}>
        <Label muted size={12} weight="600" style={{ letterSpacing: 0.6 }}>
          TEMPORARY FILES
        </Label>
        <Label size={46} weight="600" style={{ lineHeight: 54 }}>
          {formatBytes(total)}
        </Label>
        <Label muted size={13} style={{ textAlign: 'center' }}>
          in {scan.appsWithCache ?? 0} of {scan.appsScanned ?? 0} apps
          {scanning ? ' · measuring…' : scan.time ? ` · measured ${new Date(scan.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
        </Label>
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 14 }}>
          <Button title={cleaning ? 'Cleaning…' : cleanTitle} disabled={busy || !count || total <= 0} onPress={() => void startAuto(plan.selected)} />
          <Button secondary small title={scanning ? 'Measuring…' : 'Measure again'} disabled={scanning || busy} onPress={() => void measure()} />
        </View>
        {/* One line is always reserved here so the list below never jumps when the selection changes. */}
        <Label muted size={12} style={{ textAlign: 'center', marginTop: 6, minHeight: 34 }}>
          {count
            ? `Takes about ${minutes} minute${minutes === 1 ? '' : 's'}. Photos, messages and logins are never touched.`
            : 'Tick at least one app in the list below.'}
        </Label>
      </Surface>

      {stalled ? (
        <>
          <SecurityAlert
            title="The automatic cleaner has stopped"
            detail="Android stopped Tessiv's cache cleaner in the background. It still shows as on in Settings, but it isn't running, so it needs to be turned off and on once."
          />
          <Button
            secondary
            small
            title="Show me how to fix it"
            onPress={() => {
              autoPending.current = plan.selected.length ? plan.selected : null;
              setSetup('stalled');
            }}
          />
        </>
      ) : null}

      {auto?.running ? (
        <Surface style={{ padding: 20, gap: 12 }}>
          <Label weight="600">
            {auto.measuring
              ? 'Measuring what was freed…'
              : `Cleaning ${Math.min((auto.index ?? 0) + 1, auto.total ?? 1)} of ${auto.total}${auto.current ? ` · ${auto.current}` : ''}`}
          </Label>
          <ProgressBar percent={((auto.index ?? 0) / Math.max(1, auto.total ?? 1)) * 100} />
          <Label muted size={13}>
            Tessiv opens each app's page and taps Clear cache for you.{auto.freed ? ` Freed so far: ${formatBytes(auto.freed)}.` : ''}
          </Label>
          <Button secondary small title="Stop" onPress={() => void act(() => NativeSecurity.stopAutoClean()).then(() => pollAuto())} />
        </Surface>
      ) : null}
      {!auto?.running && auto?.last ? (
        <SecurityAlert
          tone={auto.last.cleaned ? 'good' : 'warning'}
          title={auto.last.cleaned ? `Freed ${formatBytes(auto.last.freed)}` : 'Nothing was cleaned'}
          detail={`Cleared ${auto.last.cleaned} of ${auto.last.total} app${auto.last.total === 1 ? '' : 's'}${auto.last.skipped ? `; ${auto.last.skipped} skipped because Android's page could not be read in time` : ''}${auto.last.stopped ? '. You stopped it early' : ''}. Measured by Android after the clean. App data and the apps you kept were not touched.`}
        />
      ) : null}
      {guided ? (
        <Surface style={{ padding: 20, gap: 12 }}>
          <Label weight="600">
            Cleaning {guided.index + 1} of {guided.queue.length} · {guided.queue[guided.index].name}
          </Label>
          <ProgressBar percent={(guided.index / guided.queue.length) * 100} />
          <Label muted size={13}>
            On the app's page, open Storage and tap Clear cache (on Xiaomi phones: Clear data › Clear cache), then go back.
            Tessiv measures it and opens the next app.{guided.freed > 0 ? ` Freed so far: ${formatBytes(guided.freed)}.` : ''}
          </Label>
          <Button
            secondary
            small
            title="Stop"
            onPress={() => {
              const freed = guided.freed;
              setGuided(null);
              setGuidedDone({ apps: guided.index, freed });
              void measure();
            }}
          />
        </Surface>
      ) : null}
      {guidedDone ? (
        <SecurityAlert
          tone="good"
          title={`Freed ${formatBytes(guidedDone.freed)}`}
          detail={`Measured across ${guidedDone.apps} app${guidedDone.apps === 1 ? '' : 's'} you cleared. The apps you kept were not touched.`}
        />
      ) : null}
      {outcome?.result === 'cleared' ? (
        <SecurityAlert
          tone="good"
          title={outcome.freed != null ? `Android freed ${formatBytes(outcome.freed)}` : 'Android cleared some cache'}
          detail="Android's quick clean chooses what to remove and usually leaves most temporary files in place. To clear the rest, use the Clean button above."
        />
      ) : null}
      {outcome?.result === 'refused' || outcome?.result === 'unsupported' ? (
        <SecurityAlert
          title="Android's quick clean isn't available here"
          detail={
            outcome.result === 'refused'
              ? "Your phone closed Android's clean-up dialog without showing it. Use the Clean button above instead."
              : "This Android version doesn't offer a clean-up dialog. Use the Clean button above instead."
          }
        />
      ) : null}

      <SectionHeader title="Apps to clean" detail="Untick the ones you want to leave alone. Tessiv remembers your choice." />
      {apps.length ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Label muted size={13} style={{ flex: 1 }}>
              {count} of {apps.length} · {formatBytes(plan.bytes)}
            </Label>
            <Button secondary small title="Select all" disabled={busy || count === apps.length} onPress={() => setKeep([])} />
            <Button secondary small title="Select none" disabled={busy || count === 0} onPress={() => setKeep(apps.map((a) => a.packageName))} />
          </View>
          <Surface>
            {apps.map((app, i) => {
              const checked = !keep.includes(app.packageName);
              return (
                <Pressable
                  key={app.packageName}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: busy }}
                  accessibilityLabel={`${app.name}, ${formatBytes(app.cache)}`}
                  accessibilityHint="Press and hold to open this app's Android page"
                  disabled={busy}
                  onPress={() => toggle(app.packageName)}
                  onLongPress={() => void openApp(app.packageName)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 10,
                    paddingHorizontal: 14,
                    minHeight: 60,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.divider,
                  }}
                >
                  <AppIcon packageName={app.packageName} name={app.name} size={36} />
                  <View style={{ flex: 1 }}>
                    <Label weight="500" size={14}>
                      {app.name}
                    </Label>
                    <Label muted size={12}>
                      {formatBytes(app.cache)}
                      {app.system ? ' · came with the phone' : ''}
                    </Label>
                  </View>
                  <Checkbox checked={checked} />
                </Pressable>
              );
            })}
          </Surface>
        </>
      ) : (
        <Label muted>No app holds temporary files right now.</Label>
      )}
      <Label muted size={12}>
        Apps keep temporary files (cache) so they open faster, and make some again as you use them.
        {(scan.appsWithCache ?? 0) > apps.length ? ` The ${apps.length} largest are listed.` : ''}
        {scan.unreadable ? ` ${scan.unreadable} apps could not be measured.` : ''} Press and hold an app to open its Android
        page.
      </Label>

      <ConfirmationSheet
        visible={setup !== null}
        title={setup === 'stalled' ? 'Turn the cleaner off and on again' : 'Turn on automatic cleaning'}
        detail={
          setup === 'stalled'
            ? "Android stopped Tessiv's cache cleaner in the background. It still shows as on, but it isn't running, and only you can restart it.\n\n1. Tap the button below.\n2. Open Tessiv cache cleaner (under Downloaded apps).\n3. Turn it off, then on again.\n4. Come back here. Cleaning starts by itself.\n\nOn Xiaomi phones this can happen when the phone closes Tessiv in the background. Allowing Autostart for Tessiv in its App info page may help."
            : "Android doesn't let one app clear another app's temporary files. With Tessiv's cache cleaner turned on, Tessiv opens each selected app's page and taps Clear cache for you.\n\nIt only works during a clean you start, only on Android's app pages, and only taps Clear cache, never Clear data.\n\n1. Tap the button below.\n2. Open Tessiv cache cleaner (under Downloaded apps) and turn it on.\n3. Come back here. Cleaning starts by itself.\n\nIf Android says the setting is restricted, open Tessiv's App info, tap ⋮ › Allow restricted settings, and try again."
        }
        confirmTitle="Open Accessibility settings"
        onClose={closeSetup}
        onConfirm={() => void act(() => NativeSecurity.openSettings('accessibility'))}
      >
        <Button
          secondary
          small
          title="Clean one by one myself instead"
          onPress={() => {
            const queue = autoPending.current ?? [];
            closeSetup();
            startGuided(queue);
          }}
        />
        {scan.canClean ? (
          <Button
            secondary
            small
            title="Use Android's quick clean (frees only part)"
            onPress={() => {
              closeSetup();
              void quickClean();
            }}
          />
        ) : null}
      </ConfirmationSheet>
      <ConfirmationSheet
        visible={explain}
        title="Allow Android's quick clean"
        detail="Android only opens its clean-up dialog for apps with All files access. Turn it on for Tessiv on the next screen and come back; the quick clean starts by itself. Tessiv uses this access only to open that dialog, and Android decides what it removes."
        confirmTitle="Open settings"
        onClose={() => setExplain(false)}
        onConfirm={() => {
          setExplain(false);
          resume.current = true;
          void act(() => NativeSecurity.openSettings('all_files_self'));
        }}
      />
    </Page>
  );
}
