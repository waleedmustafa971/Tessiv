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
    expect(text).toContain('bypass');
    expect(text).toContain('never intercepts encrypted connections');
    const start = tree!.root
      .findAllByType(Button)
      .find((b) => b.props.title === 'Start DNS monitor')!;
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
      .find((b) => b.props.title === 'Start DNS monitor')!;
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
    expect(text).toContain('75% used');
    expect(text).toContain('60% used');
    expect(text).toContain('Battery 33.5');
    expect(text).toContain('Clean Cache');
    await act(async () => {
      tree!.unmount();
    });
  });
  test('cache cleaner shows measured total and explains All files access before cleaning', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <CacheCleaner />
        </SecurityProvider>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('1.5 GB');
    const clean = tree!.root.findAllByType(Button).find((b) => b.props.title === 'Clean all 1.5 GB')!;
    await act(async () => {
      clean.props.onPress();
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
  test('cache selection switches between one-tap, guided and nothing to clean', async () => {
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
    expect(titles()).toContain('Clean all 3.0 KB');
    const big = tree!.root.findAll((n) => n.props.accessibilityRole === 'checkbox' && n.props.accessibilityLabel?.startsWith('Big'))[0];
    await act(async () => {
      big.props.onPress();
    });
    expect(NativeSecurity.setSetting).toHaveBeenCalledWith('cacheKeep', 'big.app');
    expect(titles()).toContain('Clean 1 selected · 1.0 KB');
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Clean 1 selected · 1.0 KB')!.props.onPress();
    });
    expect(NativeSecurity.autoClean).toHaveBeenCalledWith(JSON.stringify(['small.app']));
    // Accessibility is off in the fixture, so the explanation appears before anything is cleaned.
    expect(titles()).toContain('Open Accessibility settings');
    expect(titles()).toContain('Clean one by one myself instead');
    const none = tree!.root.findAllByType(Button).find((b) => b.props.title === 'Select none')!;
    await act(async () => {
      none.props.onPress();
    });
    expect(tree!.root.findAllByType(Button).find((b) => b.props.title === 'Select apps to clean')!.props.disabled).toBe(true);
    await act(async () => {
      tree!.root.findAllByType(Button).find((b) => b.props.title === 'Select all')!.props.onPress();
    });
    expect(titles()).toContain('Clean all 3.0 KB');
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
    expect(tree!.root.findByType(SecurityStatusCard).props.title).toBe(
      'Monitoring Disabled',
    );
    expect(JSON.stringify(tree!.toJSON())).toContain('Applications analyzed');
    await act(async () => {
      tree!.unmount();
    });
  });
});
