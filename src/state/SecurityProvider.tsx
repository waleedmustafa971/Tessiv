import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AccessibilityInfo, AppState, useColorScheme } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { Capabilities, Snapshot } from '../models';

const initial: Snapshot = { apps: [], events: [], settings: {}, trusted: [] };
const light = {
  background: '#F7F7F5',
  surface: '#FFFFFF',
  text: '#181818',
  secondary: '#747474',
  accent: '#256B56',
  divider: '#E8E8E6',
  warning: '#936A28',
  danger: '#AC4545',
  accentSoft: '#E4EFEA',
  warningSoft: '#F6EEDD',
  dangerSoft: '#F8E8E8',
};
const dark = {
  background: '#111213',
  surface: '#1B1C1E',
  text: '#F5F5F5',
  secondary: '#96989B',
  accent: '#75B99A',
  divider: '#303235',
  warning: '#C5A16A',
  danger: '#D88787',
  accentSoft: '#1E2F28',
  warningSoft: '#302819',
  dangerSoft: '#341F1F',
};
type Value = {
  data: Snapshot;
  caps: Capabilities | null;
  loading: boolean;
  scanning: boolean;
  error: string | null;
  ready: boolean;
  colors: typeof light;
  dark: boolean;
  reduced: boolean;
  refresh: () => Promise<void>;
  scan: () => Promise<void>;
  checking: boolean;
  checkDevice: () => Promise<void>;
  setting: (key: string, value: string) => Promise<void>;
  trust: (pkg: string, value: boolean) => Promise<void>;
  act: <T>(fn: () => Promise<T>) => Promise<T | undefined>;
};
const Context = createContext<Value | null>(null);
export function SecurityProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState(initial);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [checking, setChecking] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [systemReduced, setSystemReduced] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  const systemTheme = useColorScheme();
  const act = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        setError(null);
        return await fn();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Operation unavailable');
        return undefined;
      }
    },
    [],
  );
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [snapshot, capabilities] = await Promise.all([
        NativeSecurity.snapshot(),
        NativeSecurity.capabilities(),
      ]);
      if (mounted.current) {
        setData(JSON.parse(snapshot));
        setCaps(JSON.parse(capabilities));
        setReady(true);
        setError(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Native services unavailable');
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void refresh();
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystemReduced);
    const reduce = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setSystemReduced,
    );
    const state = AppState.addEventListener('change', (s) => {
      if (s === 'active' && !busy.current) void refresh();
    });
    return () => {
      mounted.current = false;
      reduce.remove();
      state.remove();
    };
  }, [refresh]);
  const scan = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setScanning(true);
    const result = await act(() => NativeSecurity.scan());
    if (result) setData(JSON.parse(result));
    setScanning(false);
    busy.current = false;
  }, [act]);
  const checkDevice = useCallback(async () => {
    setChecking(true);
    const result = await act(() => NativeSecurity.integrity());
    if (result && mounted.current) {
      setData((d) => ({ ...d, integrity: JSON.parse(result) }));
      // A check can add change events to the timeline.
      const snapshot = await act(() => NativeSecurity.snapshot());
      if (snapshot && mounted.current) setData(JSON.parse(snapshot));
    }
    if (mounted.current) setChecking(false);
  }, [act]);
  const setting = useCallback(
    async (key: string, value: string) => {
      const result = await act(async () => {
        await NativeSecurity.setSetting(key, value);
        return true;
      });
      if (result)
        setData((d) => ({ ...d, settings: { ...d.settings, [key]: value } }));
    },
    [act],
  );
  const trust = useCallback(
    async (pkg: string, value: boolean) => {
      await act(() => NativeSecurity.setTrusted(pkg, value));
      await refresh();
    },
    [act, refresh],
  );
  const isDark =
    data.settings.theme === 'dark' ||
    ((data.settings.theme ?? 'system') === 'system' && systemTheme === 'dark');
  return (
    <Context.Provider
      value={{
        data,
        caps,
        loading,
        scanning,
        error,
        ready,
        colors: isDark ? dark : light,
        dark: isDark,
        reduced: systemReduced || data.settings.reducedMotion === 'true',
        refresh,
        scan,
        checking,
        checkDevice,
        setting,
        trust,
        act,
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useSecurity() {
  const context = useContext(Context);
  if (!context) throw Error('SecurityProvider required');
  return context;
}
