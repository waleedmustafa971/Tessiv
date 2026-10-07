jest.mock('react-native-worklets', () =>
  require('../../node_modules/react-native-worklets/src/mock'),
);
jest.mock('react-native-reanimated', () =>
  require('react-native-reanimated/mock'),
);
jest.mock('../../specs/NativeSecurity', () => ({
  __esModule: true,
  default: {
    snapshot: jest.fn(async () =>
      JSON.stringify({
        apps: [],
        events: [],
        trusted: [],
        settings: { onboarded: 'true', theme: 'system' },
      }),
    ),
    capabilities: jest.fn(async () =>
      JSON.stringify({
        mode: 'STANDARD',
        appScan: true,
        vpn: false,
        sensorEvents: false,
        firewall: false,
        advanced: {},
      }),
    ),
    setSetting: jest.fn(async () => {}),
    setTrusted: jest.fn(async () => {}),
    scan: jest.fn(async () =>
      JSON.stringify({
        apps: [],
        events: [],
        trusted: [],
        settings: { lastScan: '1', onboarded: 'true' },
      }),
    ),
    openSettings: jest.fn(async () => {}),
    integrity: jest.fn(async () => JSON.stringify({ time: 1, checks: [], changes: 0 })),
    networkStatus: jest.fn(async () =>
      JSON.stringify({
        running: false,
        startedAt: 0,
        queries: 0,
        blocked: 0,
        failed: 0,
        upstream: null,
        lastError: null,
        recent: [],
        rules: [],
        privateDnsStrict: null,
        otherVpn: false,
        attribution: true,
        traffic: { time: 0, rx: null, tx: null, mobileRx: null, mobileTx: null },
        usageAccess: false,
      }),
    ),
    dnsActivity: jest.fn(async () => '[]'),
    appTraffic: jest.fn(async () => JSON.stringify({ available: false, reason: 'usage_access' })),
    setNetworkRule: jest.fn(async () => {}),
    startDnsMonitor: jest.fn(async () => 'started'),
    stopDnsMonitor: jest.fn(async () => {}),
    deviceVitals: jest.fn(async () =>
      JSON.stringify({
        time: 0,
        uptime: 0,
        memory: { total: 8000, available: 2000, low: false },
        storage: { total: 1000, free: 400 },
        battery: { level: 80, temperature: 33.5, charging: false, plugged: false },
        thermalStatus: 0,
        thermalHeadroom: null,
        powerSave: false,
        traffic: { time: 0, rx: null, tx: null, mobileRx: null, mobileTx: null },
      }),
    ),
    cacheScan: jest.fn(async () =>
      JSON.stringify({
        usageAccess: true,
        canClean: true,
        allFilesAccess: false,
        available: true,
        time: 1,
        total: 1610612736,
        appsWithCache: 2,
        appsScanned: 10,
        unreadable: 0,
        apps: [{ packageName: 'fixture.app', name: 'Fixture', cache: 1073741824, system: false }],
      }),
    ),
    clearAppCache: jest.fn(async () => JSON.stringify({ result: 'needs_permission' })),
    autoClean: jest.fn(async () => JSON.stringify({ result: 'needs_accessibility' })),
    autoCleanStatus: jest.fn(async () => JSON.stringify({ enabled: false, running: false, last: null })),
    stopAutoClean: jest.fn(async () => {}),
    appCache: jest.fn(async () => JSON.stringify({ packageName: 'fixture.app', cache: 0 })),
  },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  // Focus effects run once on mount, matching a screen that is focused for the whole test.
  useFocusEffect: (effect) => require('react').useEffect(effect, [effect]),
}));
global.IS_REACT_ACT_ENVIRONMENT = true;
