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
  },
}));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn() }),
}));
global.IS_REACT_ACT_ENVIRONMENT = true;
