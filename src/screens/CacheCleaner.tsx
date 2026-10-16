import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, View } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { AutoCleanStatus, CacheApp, CacheClearResult, CacheScan } from '../models';
import {
  Button,
  ConfirmationSheet,
  EmptyState,
  Label,
  LoadingState,
  Page,
  SectionHeader,
  SecurityAlert,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { cachePlan, formatBytes, parseKeep, serializeKeep } from '../core/security.cjs';

type Guided = { queue: CacheApp[]; index: number; freed: number; opened: boolean };

function Checkbox({ checked }: { checked: boolean }) {
  const { colors } = useSecurity();
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: checked ? colors.accent : colors.secondary,
        backgroundColor: checked ? colors.accent : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Label size={14} weight="600" style={{ color: colors.surface, lineHeight: 16 }}>✓</Label> : null}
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
  const [needsService, setNeedsService] = useState(false);
  // Packages waiting for the accessibility service to be turned on; cleaning starts automatically on return.
  const autoPending = useRef<string[] | null>(null);
  const keep = parseKeep(data.settings.cacheKeep);
  // Set when the user leaves to grant All files access, so cleaning continues automatically on return.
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

  const openApp = useCallback(
    (pkg: string) => act(() => NativeSecurity.openSettings(`app:${pkg}`)),
    [act],
  );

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
      if (result === 'needs_accessibility') {
        autoPending.current = queue.map((a) => a.packageName);
        setNeedsService(true);
      } else if (result === 'started' || result === 'running') void pollAuto();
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

  const cleanAll = useCallback(async () => {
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

  useEffect(() => {
    void measure();
    void pollAuto();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const pending = autoPending.current;
      if (pending) {
        // Back from Accessibility settings: start the clean the user asked for once the service is on.
        void pollAuto().then((status) => {
          if (status?.enabled && autoPending.current) {
            autoPending.current = null;
            setNeedsService(false);
            void startAuto(pending.map((pkg) => ({ packageName: pkg, name: pkg, cache: 0, system: false })));
          }
        });
        return;
      }
      if (guidedRef.current) {
        void advanceGuided();
        return;
      }
      // Returning from Android settings: the user may have just granted access.
      void measure().then((next) => {
        if (resume.current && next?.allFilesAccess) {
          resume.current = false;
          void cleanAll();
        }
      });
    });
    return () => sub.remove();
  }, [measure, cleanAll, advanceGuided, pollAuto, startAuto]);

  if (!scan)
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingState title="Measuring temporary files…" />
      </View>
    );

  if (!scan.usageAccess)
    return (
      <Page>
        <Label size={30} weight="500">
          Clean cache
        </Label>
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
  const setKeep = (next: string[]) => void setting('cacheKeep', serializeKeep(next));
  const toggle = (pkg: string) => setKeep(keep.includes(pkg) ? keep.filter((p) => p !== pkg) : [...keep, pkg]);
  const cleanTitle = cleaning
    ? 'Cleaning…'
    : plan.mode === 'all'
      ? `Clean all ${formatBytes(total)}`
      : plan.mode === 'guided'
        ? `Clean ${plan.selected.length} selected · ${formatBytes(plan.bytes)}`
        : 'Select apps to clean';

  return (
    <Page>
      <Label size={30} weight="500">
        Free up space
      </Label>
      <Label muted size={13}>
        Apps keep temporary files (cache) so they open faster. Clearing them frees space and never deletes your photos,
        messages or settings. Apps make some again as you use them.
      </Label>
      <Surface style={{ padding: 24, gap: 10, alignItems: 'center' }}>
        <Label muted size={12}>
          TEMPORARY FILES FOUND
        </Label>
        <Label size={44} weight="500">
          {formatBytes(total)}
        </Label>
        <Label muted size={13} style={{ textAlign: 'center' }}>
          {scan.appsWithCache ?? 0} of {scan.appsScanned ?? 0} apps have temporary files
          {scanning ? ' · updating…' : scan.time ? ` · measured ${new Date(scan.time).toLocaleTimeString()}` : ''}
        </Label>
        <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 8 }}>
          <Button
            title={cleanTitle}
            disabled={cleaning || guided !== null || auto?.running === true || plan.mode === 'none' || total <= 0}
            onPress={() => {
              if (plan.mode === 'all') void cleanAll();
              else void startAuto(plan.selected);
            }}
          />
          <Button
            secondary
            title={scanning ? 'Measuring…' : 'Measure again'}
            disabled={scanning || cleaning || guided !== null || auto?.running === true}
            onPress={() => void measure()}
          />
        </View>
        {plan.mode === 'guided' ? (
          <Label muted size={12} style={{ textAlign: 'center' }}>
            You're keeping {plan.keptCount} app{plan.keptCount === 1 ? '' : 's'}. Tessiv clears the selected apps
            automatically; you'll see each app's page flash by.
          </Label>
        ) : null}
      </Surface>

      {auto?.running ? (
        <Surface style={{ padding: 20, gap: 10 }}>
          <Label weight="500">
            Cleaning {(auto.index ?? 0) + 1} of {auto.total}{auto.current ? `: ${auto.current}` : ''}
          </Label>
          <Label muted size={13}>
            Tessiv opens each app's page and taps Clear cache for you. {auto.freed ? `Freed so far: ${formatBytes(auto.freed)}.` : ''}
          </Label>
          <Button secondary title="Stop" onPress={() => void act(() => NativeSecurity.stopAutoClean()).then(() => pollAuto())} />
        </Surface>
      ) : null}
      {!auto?.running && auto?.last ? (
        <SecurityAlert
          tone="neutral"
          title={`Freed ${formatBytes(auto.last.freed)}`}
          detail={`Cleared ${auto.last.cleaned} of ${auto.last.total} app${auto.last.total === 1 ? '' : 's'}${auto.last.skipped ? `; ${auto.last.skipped} skipped (the page could not be read in time)` : ''}${auto.last.stopped ? '. Stopped by you' : ''}. Freed space is what Android reports right after; its storage figures can take a while to catch up. App data and kept apps were not touched.`}
        />
      ) : null}
      {guided ? (
        <Surface style={{ padding: 20, gap: 10 }}>
          <Label weight="500">
            Cleaning {guided.index + 1} of {guided.queue.length}: {guided.queue[guided.index].name}
          </Label>
          <Label muted size={13}>
            On the app's page, open Storage and tap Clear cache (on HyperOS: Clear data › Clear cache), then go back.
            Tessiv measures it and opens the next app. {guided.freed > 0 ? `Freed so far: ${formatBytes(guided.freed)}.` : ''}
          </Label>
          <Button
            secondary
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
          tone="neutral"
          title={`Freed ${formatBytes(guidedDone.freed)}`}
          detail={`Measured across ${guidedDone.apps} app${guidedDone.apps === 1 ? '' : 's'} you cleared. Kept apps were not touched.`}
        />
      ) : null}
      {outcome?.result === 'cleared' ? (
        <SecurityAlert
          tone="neutral"
          title={outcome.freed != null ? `Freed ${formatBytes(outcome.freed)}` : 'Cache cleared'}
          detail={
            outcome.freed != null
              ? 'Measured before and after Android cleared the caches. Apps rebuild some cache as you use them.'
              : 'Android cleared app caches, but the freed amount could not be measured.'
          }
        />
      ) : null}
      {outcome?.result === 'refused' || outcome?.result === 'unsupported' ? (
        <SecurityAlert
          title="Android didn't allow one-tap cleaning here"
          detail={
            outcome.result === 'refused'
              ? "Your phone closed Android's clean-all dialog without showing it. Tessiv can clear the apps automatically instead."
              : "This Android version doesn't offer the clean-all dialog. Tessiv can clear the apps automatically instead."
          }
        />
      ) : null}
      {(outcome?.result === 'refused' || outcome?.result === 'unsupported') && plan.selected.length ? (
        <Button title="Clean automatically instead" onPress={() => void startAuto(plan.selected)} />
      ) : null}

      <SectionHeader
        title="Apps with temporary files"
        detail="Untick apps you want to leave alone. Tessiv remembers your choice. Press and hold an app to open its Android page."
      />
      {apps.length ? (
        <>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Button secondary title="Select all" onPress={() => setKeep([])} />
            </View>
            <View style={{ flex: 1 }}>
              <Button secondary title="Select none" onPress={() => setKeep(apps.map((a) => a.packageName))} />
            </View>
          </View>
          <Label muted size={12}>
            {plan.selected.length} of {apps.length} selected · {formatBytes(plan.bytes)}
          </Label>
          <Surface>
            {apps.map((app) => {
              const checked = !keep.includes(app.packageName);
              return (
                <Pressable
                  key={app.packageName}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked }}
                  accessibilityLabel={`${app.name}, ${formatBytes(app.cache)}`}
                  onPress={() => toggle(app.packageName)}
                  onLongPress={() => void openApp(app.packageName)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 14,
                    padding: 14,
                    minHeight: 60,
                    borderBottomWidth: 0.5,
                    borderBottomColor: colors.divider,
                  }}
                >
                  <Checkbox checked={checked} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Label weight="500" size={14}>
                      {app.name}
                    </Label>
                    <Label muted size={11}>
                      {app.system ? `${app.packageName} · system` : app.packageName}
                    </Label>
                  </View>
                  <Label size={13} muted={!checked}>
                    {formatBytes(app.cache)}
                  </Label>
                </Pressable>
              );
            })}
          </Surface>
        </>
      ) : (
        <Label muted>No app holds cache right now.</Label>
      )}
      <Label muted size={12}>
        Cache is temporary data apps keep to open faster. Clearing it frees
        space now; photos, messages, settings and logins are not affected.
        {(scan.appsWithCache ?? 0) > apps.length ? ` The ${apps.length} largest are listed.` : ''}
        {scan.unreadable ? ` ${scan.unreadable} apps could not be measured.` : ''}
      </Label>
      <ConfirmationSheet
        visible={needsService}
        title="Turn on automatic cleaning"
        detail={"Android doesn't let apps clear other apps' caches directly. With Tessiv's cache cleaner turned on in Accessibility, Tessiv opens each selected app's page and taps Clear cache for you.\n\nIt only acts while a clean you started is running, only on Android's app info screens, and only taps Clear cache, never Clear data. It doesn't read or store anything else.\n\nIn the list, open Tessiv cache cleaner and turn it on, then come back. If Android says the setting is restricted, open Tessiv's App info, tap ⋮ › Allow restricted settings, and try again."}
        confirmTitle="Open Accessibility settings"
        onClose={() => {
          autoPending.current = null;
          setNeedsService(false);
        }}
        onConfirm={() => void act(() => NativeSecurity.openSettings('accessibility'))}
      >
        <Button
          secondary
          title="Clean one by one myself instead"
          onPress={() => {
            const queue = apps.filter((a) => autoPending.current?.includes(a.packageName));
            autoPending.current = null;
            setNeedsService(false);
            startGuided(queue);
          }}
        />
      </ConfirmationSheet>
      <ConfirmationSheet
        visible={explain}
        title="Allow one-tap cleaning"
        detail="Android only opens its clean-all-cache dialog for apps with All files access. Turn it on for Tessiv on the next screen and come back; cleaning will start automatically. Tessiv uses this access only to open that dialog."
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
