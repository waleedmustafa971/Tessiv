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
import NativeSecurity from '../../specs/NativeSecurity';
describe('real UI components with test-only native fixtures', () => {
  test('unavailable network state is explicit and opens actual settings bridge', async () => {
    let tree: renderer.ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(
        <SecurityProvider>
          <Network />
        </SecurityProvider>,
      );
    });
    expect(JSON.stringify(tree!.toJSON())).toContain('Monitoring unavailable');
    const button = tree!.root.findByType(Button);
    await act(async () => {
      button.props.onPress();
    });
    expect(NativeSecurity.openSettings).toHaveBeenCalledWith('vpn');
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
