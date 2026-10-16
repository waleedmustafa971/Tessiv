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
    aiStatus: jest.fn(async () => JSON.stringify(global.__aiStatus)),
    aiDownload: jest.fn(async () => JSON.stringify({ result: 'started' })),
    aiCancelDownload: jest.fn(async () => {}),
    aiImport: jest.fn(async () => JSON.stringify({ result: 'cancelled' })),
    aiLoad: jest.fn(async () => {}),
    aiUnload: jest.fn(async () => {}),
    aiDelete: jest.fn(async () => {}),
    aiGenerate: jest.fn(async () => {}),
    aiCancel: jest.fn(async () => {}),
    autoClean: jest.fn(async () => JSON.stringify({ result: 'needs_accessibility' })),
    autoCleanStatus: jest.fn(async () => JSON.stringify({ enabled: false, running: false, last: null })),
    stopAutoClean: jest.fn(async () => {}),
    appCache: jest.fn(async () => JSON.stringify({ packageName: 'fixture.app', cache: 0 })),
    takeSharedText: jest.fn(async () => ''),
    indicatorStatus: jest.fn(async () =>
      JSON.stringify({
        verified: true,
        version: 20261016,
        created: '2026-10-16',
        sources: [{ id: 'assoechap', name: 'Echap stalkerware indicators', url: 'https://github.com/AssoEchap/stalkerware-indicators', license: 'CC BY 4.0' }],
        stalkerware: 148,
        watchware: 27,
        packages: 646,
        certificates: 1001,
        domains: 1300,
        samples: 2900,
        officialApps: 7,
      }),
    ),
    reviewImage: jest.fn(async () =>
      JSON.stringify({ result: 'read', width: 1080, height: 2400, codes: [{ text: 'https://bit.ly/pay-fine', format: 'QR_CODE' }], text: 'Pay your fine now', ocrMillis: 900, ocrError: null }),
    ),
    reviewSharedImage: jest.fn(async () => JSON.stringify({ result: 'refused', message: 'The image is larger than 30 MB.' })),
    blockerStatus: jest.fn(async () => JSON.stringify(global.__blocker)),
    setBlockedApps: jest.fn(async (list) => JSON.stringify({ ...global.__blocker, selection: list ? list.split(',') : [] })),
    startBlocker: jest.fn(async () => JSON.stringify({ result: 'started', message: null })),
    stopBlocker: jest.fn(async () => JSON.stringify({ resumedDns: false })),
    checkMessage: jest.fn(async () =>
      JSON.stringify({
        level: 'warning',
        title: 'Strong warning signs',
        detail: 'Fixture detail.',
        length: 60,
        truncated: false,
        signals: [{ id: 'credentials', level: 'warning', title: 'Asks for codes, passwords or card details', detail: 'Fixture.' }],
        links: [
          {
            text: 'https://paypa1-secure.help/login',
            scheme: 'https',
            host: 'paypa1-secure.help',
            unicodeHost: 'paypa1-secure.help',
            idn: false,
            registrable: 'paypa1-secure.help',
            signals: [{ id: 'lookalike', level: 'warning', title: 'Imitates PayPal', detail: 'Fixture.' }],
          },
        ],
      }),
    ),
  },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
  // Focus effects run once on mount, matching a screen that is focused for the whole test.
  useFocusEffect: (effect) => require('react').useEffect(effect, [effect]),
}));
global.IS_REACT_ACT_ENVIRONMENT = true;
// Default AI fixture: turned off, as on a fresh install.
global.__aiStatusBase = {
  enabled: false,
  availability: { state: 'disabled', available: false, message: 'AI Security Analyst is off. Tessiv works normally without it.' },
  capability: { supported: true, reasons: [] },
  model: { id: 'gemma3-1b-it-int4', name: 'Gemma 3 1B Instruct', version: 'int4', license: 'Gemma Terms of Use', repository: 'https://huggingface.co/litert-community/Gemma3-1B-IT', installed: false, bytes: 0, expectedBytes: 584417280, sha256: null, installedAt: null, source: null },
  storageBytes: 0,
  engine: { state: 'unloaded', loadMillis: 0, error: null, deviceRamTotal: 8e9, deviceRamAvailable: 3e9 },
  download: { active: false, downloaded: 0, total: 584417280, error: null },
  idleMinutes: 5,
  gated: true,
  models: [],
};
global.__aiStatus = global.__aiStatusBase;
global.__blocker = {
  running: false,
  startedAt: 0,
  attempts: 0,
  blocked: [],
  skipped: [],
  selection: [],
  wanted: false,
  lastError: null,
  lastStop: null,
  attribution: true,
  perApp: [],
  labels: {},
};
