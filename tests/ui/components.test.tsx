import React from 'react';
import renderer, { act } from 'react-test-renderer';
import {
  SecurityProvider,
  useSecurity,
} from '../../src/state/SecurityProvider';
import {
  Button,
  EmptyState,
  Label,
  SecurityStatusCard,
} from '../../src/components/ui';
import Network from '../../src/screens/Network';
import Home from '../../src/screens/Home';
import CacheCleaner from '../../src/screens/CacheCleaner';
import AskTessiv from '../../src/screens/AskTessiv';
import { SafeAreaProvider } from 'react-native-safe-area-context';
// The app wraps every screen in SafeAreaProvider; tests give it fixed metrics.
const safeArea = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
import AiAnalyst from '../../src/screens/AiAnalyst';
import { DeviceEventEmitter } from 'react-native';
import { Chip } from '../../src/components/ui';
const aiFixture = (patch: object) => {
  (global as any).__aiStatus = { ...(global as any).__aiStatusBase, ...patch };
};
import NativeSecurity from '../../specs/NativeSecurity';
describe('real UI components with test-only native fixtures', () => {
  test('network screen states DNS-only coverage and starts the monitor through the bridge', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Network />
        </SecurityProvider>,
      );
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('Off');
    expect(text).toContain('slip past it');
    expect(text).toContain('never opens your private connections');
    const start = tree!.root
      .findAllByType(Button)
      .find((b) => b.props.title === 'Start website watch')!;
    await act(async () => {
      start.props.onPress();
    });
    expect(NativeSecurity.startDnsMonitor).toHaveBeenCalledTimes(1);
    await act(async () => {
      tree!.unmount();
    });
  });
  test('starting while another VPN is active requires explicit confirmation', async () => {
    const status = JSON.parse(await NativeSecurity.networkStatus());
    (NativeSecurity.networkStatus as jest.Mock).mockImplementation(async () =>
      JSON.stringify({ ...status, otherVpn: true }),
    );
    (NativeSecurity.startDnsMonitor as jest.Mock).mockClear();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Network />
        </SecurityProvider>,
      );
    });
    const start = tree!.root
      .findAllByType(Button)
      .find((b) => b.props.title === 'Start website watch')!;
    await act(async () => {
      start.props.onPress();
    });
    expect(NativeSecurity.startDnsMonitor).not.toHaveBeenCalled();
    const confirm = tree!.root
      .findAllByType(Button)
      .find((b) => b.props.title === 'Disconnect it and start')!;
    await act(async () => {
      confirm.props.onPress();
    });
    expect(NativeSecurity.startDnsMonitor).toHaveBeenCalledTimes(1);
    (NativeSecurity.networkStatus as jest.Mock).mockImplementation(async () => JSON.stringify(status));
    await act(async () => {
      tree!.unmount();
    });
  });
  test('dashboard shows live readings from the native bridge', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Home />
        </SecurityProvider>,
      );
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('75%');
    expect(text).toContain('60%');
    expect(text).toContain('Battery 33.5');
    expect(text).toContain('Free up space');
    expect(text).toContain('Zero-click protection');
    await act(async () => {
      tree!.unmount();
    });
  });
  test("cache cleaner cleans app by app and keeps Android's partial quick clean as an explained fallback", async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <CacheCleaner />
        </SecurityProvider>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('1.5 GB');
    // The main button never uses Android's clean-all dialog, which only trims part of the cache.
    const clean = tree!.root.findAllByType(Button).find((b) => /^Clean \d+ apps? · /.test(b.props.title))!;
    await act(async () => {
      clean.props.onPress();
    });
    expect(NativeSecurity.autoClean).toHaveBeenCalled();
    expect(NativeSecurity.clearAppCache).not.toHaveBeenCalled();
    const quick = tree!.root.findAllByType(Button).find((b) => b.props.title === "Use Android's quick clean (frees only part)")!;
    await act(async () => {
      quick.props.onPress();
    });
    expect(NativeSecurity.clearAppCache).toHaveBeenCalledTimes(1);
    const open = tree!.root.findAllByType(Button).find((b) => b.props.title === 'Open settings')!;
    await act(async () => {
      open.props.onPress();
    });
    expect(NativeSecurity.openSettings).toHaveBeenCalledWith('all_files_self');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('cache selection decides which apps are cleaned, and a stalled cleaner gets its own instructions', async () => {
    (NativeSecurity.cacheScan as jest.Mock).mockImplementationOnce(async () =>
      JSON.stringify({
        usageAccess: true, canClean: true, allFilesAccess: true, available: true, time: 1, total: 3072,
        appsWithCache: 2, appsScanned: 2, unreadable: 0,
        apps: [
          { packageName: 'big.app', name: 'Big', cache: 2048, system: false },
          { packageName: 'small.app', name: 'Small', cache: 1024, system: false },
        ],
      }),
    );
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <CacheCleaner />
        </SecurityProvider>,
      );
    });
    const titles = () => tree!.root.findAllByType(Button).map((b) => b.props.title);
    expect(titles()).toContain('Clean 2 apps · 3.0 KB');
    const big = tree!.root.findAll((n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel?.startsWith('Big'))[0];
    await act(async () => {
      big.props.onPress();
    });
    expect(NativeSecurity.setSetting).toHaveBeenCalledWith('cacheKeep', 'big.app');
    expect(titles()).toContain('Clean 1 app · 1.0 KB');
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Clean 1 app · 1.0 KB')!.props.onPress();
    });
    expect(NativeSecurity.autoClean).toHaveBeenCalledWith(JSON.stringify(['small.app']));
    // Accessibility is off in the fixture, so the explanation appears before anything is cleaned.
    expect(titles()).toContain('Open Accessibility settings');
    expect(titles()).toContain('Clean one by one myself instead');
    expect(JSON.stringify(tree!.toJSON())).toContain('Turn on automatic cleaning');
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Cancel')!.props.onPress();
    });
    // Turned on in Settings but not run by Android: asking the user to "turn it on" would send them in circles.
    (NativeSecurity.autoClean as jest.Mock).mockImplementationOnce(async () => JSON.stringify({ result: 'needs_restart' }));
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Clean 1 app · 1.0 KB')!.props.onPress();
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Turn the cleaner off and on again');
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Cancel')!.props.onPress();
    });
    const none = tree!.root.findAllByType(Button).find((b) => b.props.title === 'Select none')!;
    await act(async () => {
      none.props.onPress();
    });
    expect(tree!.root.findAllByType(Button).find((b) => b.props.title === 'Choose apps to clean')!.props.disabled).toBe(true);
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Select all')!.props.onPress();
    });
    expect(titles()).toContain('Clean 2 apps · 3.0 KB');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('cache cleaner asks for usage access instead of guessing sizes', async () => {
    (NativeSecurity.cacheScan as jest.Mock).mockImplementationOnce(async () =>
      JSON.stringify({ usageAccess: false, canClean: true, allFilesAccess: false, available: false }),
    );
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <CacheCleaner />
        </SecurityProvider>,
      );
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('Usage access');
    expect(text).not.toContain('GB');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('AI disabled: Ask Tessiv explains and never generates', async () => {
    aiFixture({});
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<SafeAreaProvider initialMetrics={safeArea}><SecurityProvider><AskTessiv {...({ route: { params: { task: 'summary', days: 1 } } } as any)} /></SecurityProvider></SafeAreaProvider>);
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('AI Security Analyst is off');
    expect(text).toContain('Everything else in Tessiv keeps working');
    expect(NativeSecurity.aiGenerate).not.toHaveBeenCalled();
    await act(async () => tree!.unmount());
  });
  test('model download uses the token once and delete needs confirmation', async () => {
    aiFixture({ enabled: true, availability: { state: 'not_installed', available: false, message: 'Download or import the model.' } });
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<SecurityProvider><AiAnalyst /></SecurityProvider>);
    });
    const button = (title: string) => tree!.root.findAllByType(Button).find((b) => b.props.title === title)!;
    await act(async () => button('Download model (557.3 MB)').props.onPress());
    const input = tree!.root.findAll((n) => n.props.accessibilityLabel === 'Hugging Face access token' && n.props.onChangeText)[0];
    expect(input.props.secureTextEntry).toBe(true);
    await act(async () => input.props.onChangeText('hf_exampletoken'));
    await act(async () => button('Start download').props.onPress());
    expect(NativeSecurity.aiDownload).toHaveBeenCalledWith('hf_exampletoken');
    expect(tree!.root.findAll((n) => n.props.value === 'hf_exampletoken').length).toBe(0);
    await act(async () => tree!.unmount());

    aiFixture({ enabled: true, availability: { state: 'installed', available: true, message: 'Installed.' }, model: { ...(global as any).__aiStatusBase.model, installed: true, bytes: 584417280, sha256: 'ab'.repeat(32), source: 'huggingface' }, storageBytes: 584417280 });
    await act(async () => {
      tree = renderer.create(<SecurityProvider><AiAnalyst /></SecurityProvider>);
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('557.3 MB');
    await act(async () => button('Delete model').props.onPress());
    expect(NativeSecurity.aiDelete).not.toHaveBeenCalled();
    await act(async () => tree!.root.findAllByType(Button).filter((b) => b.props.title === 'Delete model').pop()!.props.onPress());
    expect(NativeSecurity.aiDelete).toHaveBeenCalledTimes(1);
    await act(async () => tree!.unmount());
    aiFixture({});
  });
  test('an ungated model downloads directly without asking for a token', async () => {
    aiFixture({ enabled: true, gated: false, availability: { state: 'not_installed', available: false, message: 'Download or import the model.' }, model: { ...(global as any).__aiStatusBase.model, name: 'Gemma 4 E2B Instruct', expectedBytes: 2588147712 } });
    (NativeSecurity.aiDownload as jest.Mock).mockClear();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<SecurityProvider><AiAnalyst /></SecurityProvider>);
    });
    await act(async () => tree!.root.findAllByType(Button).find((b) => b.props.title === 'Download model (2.4 GB)')!.props.onPress());
    expect(NativeSecurity.aiDownload).toHaveBeenCalledWith('');
    expect(tree!.root.findAll((n) => n.props.accessibilityLabel === 'Hugging Face access token' && n.props.onChangeText).length).toBe(0);
    await act(async () => tree!.unmount());
    aiFixture({});
  });
  test('answers stream from native events for the matching request only', async () => {
    aiFixture({ enabled: true, availability: { state: 'installed', available: true, message: 'Installed.' }, model: { ...(global as any).__aiStatusBase.model, installed: true } });
    (NativeSecurity.aiGenerate as jest.Mock).mockClear();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<SafeAreaProvider initialMetrics={safeArea}><SecurityProvider><AskTessiv {...({ route: { params: undefined } } as any)} /></SecurityProvider></SafeAreaProvider>);
    });
    const chip = tree!.root.findAllByType(Chip).find((c) => c.props.label === 'Which apps should I review first?')!;
    await act(async () => chip.props.onPress());
    const [requestId, task] = (NativeSecurity.aiGenerate as jest.Mock).mock.calls[0];
    expect(task).toBe('prioritize');
    const send = (event: object) => DeviceEventEmitter.emit('TessivAi', { payload: JSON.stringify(event) });
    await act(async () => {
      send({ requestId: 'someone-else', type: 'token', text: 'IGNORED', data: null });
      send({ requestId, type: 'context', text: null, data: { overview: { appsAnalyzed: 3 } } });
      send({ requestId, type: 'token', text: 'Start with ', data: null });
      send({ requestId, type: 'token', text: 'the high-priority group.', data: null });
      send({ requestId, type: 'done', text: null, data: null });
    });
    const text = JSON.stringify(tree!.toJSON());
    expect(text).toContain('Start with the high-priority group.');
    expect(text).not.toContain('IGNORED');
    expect(text).toContain('Tessiv\'s rules decide risk');
    expect(text).toContain('What Tessiv shared with the AI');
    await act(async () => tree!.unmount());
    aiFixture({});
  });
  test('theme selection is persisted through the bridge', async () => {
    function Harness() {
      const { setting, dark } = useSecurity();
      return (
        <>
          <Label>{dark ? 'Dark selected' : 'Light selected'}</Label>
          <Button
            title="Use dark"
            onPress={() => {
              void setting('theme', 'dark');
            }}
          />
        </>
      );
    }
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Harness />
        </SecurityProvider>,
      );
    });
    await act(async () => {
      tree!.root.findByType(Button).props.onPress();
    });
    expect(NativeSecurity.setSetting).toHaveBeenCalledWith('theme', 'dark');
    expect(JSON.stringify(tree!.toJSON())).toContain('Dark selected');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('empty state renders meaningful guidance', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <EmptyState title="No observations" detail="Run an audit" />
        </SecurityProvider>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Run an audit');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('dashboard uses unavailable metrics and cannot claim protection active', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Home />
        </SecurityProvider>,
      );
    });
    const text = JSON.stringify(tree!.toJSON());
    // Before any check the dashboard asks to check, and never shows protection as on.
    expect(text).toContain("Let's check your phone");
    expect(text).toContain('Check my phone now');
    expect(text).toContain('Watch is off');
    expect(text).not.toContain('All clear');
    await act(async () => {
      tree!.unmount();
    });
  });
});

describe('scam checker', () => {
  test('shared text is checked natively and every warning stays visible without the AI', async () => {
    const ScamCheck = require('../../src/screens/ScamCheck').default;
    (NativeSecurity.checkMessage as jest.Mock).mockClear();
    const text = 'PayPal: verify your account at https://paypa1-secure.help/login';
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <ScamCheck route={{ key: 'k', name: 'ScamCheck', params: { text, source: 'share', nonce: 1 } }} navigation={{} as never} />
        </SecurityProvider>,
      );
    });
    expect(NativeSecurity.checkMessage).toHaveBeenCalledWith(text);
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Strong warning signs');
    expect(json).toContain('Imitates PayPal');
    expect(json).toContain('Asks for codes, passwords or card details');
    expect(json).toContain('Shared from another app');
    expect(json).toContain('did not open them');
    // The AI is off in the default fixture, so no explanation button is offered.
    expect(tree!.root.findAllByType(Button).some((b) => b.props.title === 'Explain with Tessiv AI')).toBe(false);
    await act(async () => {
      tree!.unmount();
    });
  });
});

describe('internet blocker', () => {
  const Blocker = require('../../src/screens/Blocker').default;
  const app = { name: 'Flashlight', packageName: 'com.example.flashlight', version: '1', installer: null, firstInstall: 0, lastUpdate: 0, system: false, apkReadable: true, splitApks: 0, permissions: [], certificates: [], findings: [], accessibilityDeclared: false, adminDeclared: false };
  const render = async () => {
    (NativeSecurity.snapshot as jest.Mock).mockImplementationOnce(async () =>
      JSON.stringify({ apps: [app], events: [], trusted: [], settings: { onboarded: 'true', lastScan: '1' } }),
    );
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Blocker />
        </SecurityProvider>,
      );
    });
    return tree!;
  };
  afterEach(() => {
    (global as any).__blocker = { ...(global as any).__blocker, running: false, selection: [], wanted: false, lastStop: null };
  });

  test('an empty selection cannot start, and the DNS monitor pause needs confirmation', async () => {
    let tree = await render();
    const block = () => tree.root.findAllByType(Button).find((b) => /^Block/.test(b.props.title))!;
    expect(block().props.disabled).toBe(true);
    await act(async () => {
      tree.unmount();
    });
    (global as any).__blocker = { ...(global as any).__blocker, selection: ['com.example.flashlight'] };
    const status = JSON.parse(await NativeSecurity.networkStatus());
    (NativeSecurity.networkStatus as jest.Mock).mockImplementation(async () => JSON.stringify({ ...status, running: true }));
    (NativeSecurity.startBlocker as jest.Mock).mockClear();
    tree = await render();
    expect(block().props.title).toBe('Block 1 app');
    await act(async () => {
      block().props.onPress();
    });
    expect(NativeSecurity.startBlocker).not.toHaveBeenCalled();
    const confirm = tree.root.findAllByType(Button).find((b) => b.props.title === 'Pause it and block')!;
    await act(async () => {
      confirm.props.onPress();
    });
    expect(NativeSecurity.startBlocker).toHaveBeenCalledTimes(1);
    (NativeSecurity.networkStatus as jest.Mock).mockImplementation(async () => JSON.stringify(status));
    await act(async () => {
      tree.unmount();
    });
  });

  test('blocking that ended without the user is reported, never shown as active', async () => {
    (global as any).__blocker = {
      ...(global as any).__blocker,
      running: false,
      wanted: true,
      selection: ['com.example.flashlight'],
      lastStop: { time: 1, reason: 'Android disconnected the internet blocker.', expected: false },
    };
    const tree = await render();
    const json = JSON.stringify(tree.toJSON());
    expect(json).toContain('Blocking has stopped');
    expect(json).toContain('Android disconnected the internet blocker.');
    expect(json).not.toContain('"Blocking"');
    await act(async () => {
      tree.unmount();
    });
  });
});

describe('screenshot and QR review', () => {
  test('text read from an image is shown for correction and only checked when the user asks', async () => {
    const ScamCheck = require('../../src/screens/ScamCheck').default;
    (NativeSecurity.checkMessage as jest.Mock).mockClear();
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <ScamCheck route={{ key: 'k', name: 'ScamCheck', params: undefined }} navigation={{} as never} />
        </SecurityProvider>,
      );
    });
    const pick = tree!.root.findAllByType(Button).find((b) => b.props.title === 'Check a screenshot or QR code')!;
    await act(async () => {
      pick.props.onPress();
    });
    expect(NativeSecurity.reviewImage).toHaveBeenCalledTimes(1);
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('1 QR code found');
    expect(json).toContain('was not opened');
    const input = tree!.root.findByProps({ accessibilityLabel: 'Message to check' });
    expect(input.props.value).toBe('https://bit.ly/pay-fine\n\nPay your fine now');
    expect(NativeSecurity.checkMessage).not.toHaveBeenCalled();
    await act(async () => {
      tree!.unmount();
    });
  });

  test('a refused shared image explains why', async () => {
    const ScamCheck = require('../../src/screens/ScamCheck').default;
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <ScamCheck route={{ key: 'k', name: 'ScamCheck', params: { image: true, source: 'share', nonce: 2 } }} navigation={{} as never} />
        </SecurityProvider>,
      );
    });
    expect(NativeSecurity.reviewSharedImage).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(tree!.toJSON())).toContain('larger than 30 MB');
    await act(async () => {
      tree!.unmount();
    });
  });
});

describe('spyware check', () => {
  const SpywareCheck = require('../../src/screens/SpywareCheck').default;
  const render = async (apps: object[], trusted: string[] = []) => {
    (NativeSecurity.snapshot as jest.Mock).mockImplementationOnce(async () =>
      JSON.stringify({ apps, events: [], trusted, settings: { onboarded: 'true', lastScan: '1700000000000' } }),
    );
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <SpywareCheck />
        </SecurityProvider>,
      );
    });
    return tree!;
  };
  const app = (name: string, ids: string[]) => ({ name, packageName: `pkg.${name.toLowerCase()}`, version: '1', installer: null, firstInstall: 0, lastUpdate: 0, system: false, apkReadable: true, splitApks: 0, permissions: [], certificates: [], accessibilityDeclared: false, adminDeclared: false, findings: ids.map((id) => ({ id, severity: 'warning', explanation: `${id} explanation`, recommendation: '' })) });

  test('known stalkerware is listed with safety advice and the verified source', async () => {
    const tree = await render([app('Tracker', ['stalkerware_certificate']), app('Notes', [])]);
    const json = JSON.stringify(tree.toJSON());
    expect(json).toContain('1 app to check');
    expect(json).toContain('Known stalkerware');
    expect(json).toContain('stalkerware_certificate explanation');
    expect(json).toContain('If you think someone is monitoring you');
    expect(json).toContain('checked for tampering');
    expect(json).toContain('CC BY 4.0');
    await act(async () => {
      tree.unmount();
    });
  });

  test('a clean result never claims the phone is safe', async () => {
    const tree = await render([app('Notes', [])]);
    const json = JSON.stringify(tree.toJSON());
    expect(json).toContain('No known spyware found');
    expect(json).toContain('does not prove the phone is clean');
    expect(json).not.toContain('If you think someone is monitoring you');
    await act(async () => {
      tree.unmount();
    });
  });
});

describe('zero-click protection', () => {
  test('shows real facts, marks steps only the user can check, and never promises full protection', async () => {
    const ZeroClick = require('../../src/screens/ZeroClick').default;
    (NativeSecurity.snapshot as jest.Mock).mockImplementationOnce(async () =>
      JSON.stringify({
        apps: [],
        events: [],
        trusted: [],
        settings: { onboarded: 'true', lastScan: '1' },
        integrity: { time: 1, changes: 0, checks: [{ id: 'security_patch', status: 'review', value: '2024-03-05', title: '', detail: '', action: null }] },
      }),
    );
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <ZeroClick />
        </SecurityProvider>,
      );
    });
    const json = JSON.stringify(tree!.toJSON());
    expect(json).toContain('Make zero-click attacks harder');
    expect(json).toContain('over a year old');
    expect(json).toContain('No app can stop every one');
    expect(json).toContain('2024-03-05');
    expect(json).toContain('On for 10 days');
    expect(json).toContain('Needs Android 16 or newer');
    expect(json).toContain('Check yourself');
    expect(json).not.toMatch(/fully protected|guaranteed/i);
    const confirm = tree!.root.findAllByType(Button).find((b) => b.props.title === 'I have done this')!;
    await act(async () => {
      confirm.props.onPress();
    });
    expect(NativeSecurity.setSetting).toHaveBeenCalledWith('zcMessaging', 'true');
    await act(async () => {
      tree!.unmount();
    });
  });
});
