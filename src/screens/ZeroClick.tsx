import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { NetworkStatus, Routes } from '../models';
import { Button, Icon, Label, Page, StatusRing, Surface } from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { zeroClickChecklist } from '../core/security.cjs';

type Step = {
  id: string;
  title: string;
  status: 'done' | 'todo' | 'self' | 'unavailable';
  detail: string;
  action: { label: string; route?: keyof Routes; tab?: string; settings?: string; confirm?: string } | null;
};

export default function ZeroClick() {
  const { data, colors, act, setting } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [hardening, setHardening] = useState<{ api: number; uptime: number; advancedProtection: string } | null>(null);
  const [network, setNetwork] = useState<NetworkStatus | null>(null);
  useFocusEffect(
    useCallback(() => {
      NativeSecurity.hardeningStatus().then((r) => setHardening(JSON.parse(r))).catch(() => setHardening(null));
      NativeSecurity.networkStatus().then((r) => setNetwork(JSON.parse(r))).catch(() => setNetwork(null));
    }, []),
  );

  const list = zeroClickChecklist({
    integrity: data.integrity ?? null,
    hardening,
    apps: data.apps,
    settings: data.settings,
    network,
    trusted: data.trusted,
  }) as { items: Step[]; done: number; counted: number };
  const color = (s: Step['status']) =>
    s === 'done' ? colors.accent : s === 'todo' ? colors.warning : s === 'self' ? colors.secondary : colors.divider;
  const label = (s: Step['status']) =>
    s === 'done' ? 'Done' : s === 'todo' ? 'To do' : s === 'self' ? 'Check yourself' : 'Not on this phone';
  const run = (step: Step) => {
    const a = step.action;
    if (!a) return;
    if (a.route) nav.navigate(a.route as never);
    else if (a.tab) nav.navigate('Main', { screen: a.tab } as never);
    else if (a.settings) void act(() => NativeSecurity.openSettings(a.settings!));
    else if (a.confirm) void setting(a.confirm, 'true');
  };

  return (
    <Page>
      <View style={{ alignItems: 'center', gap: 14 }}>
        <StatusRing parts={list.items.map((i) => color(i.status))} size={170}>
          <Label size={34} weight="500">
            {list.done}/{list.counted}
          </Label>
          <Label muted size={12}>
            steps done
          </Label>
        </StatusRing>
        <Label size={24} weight="500" style={{ textAlign: 'center' }}>
          Make zero-click attacks harder
        </Label>
        <Label muted style={{ textAlign: 'center' }}>
          Some attacks need no tap from you: a message, call or picture arriving is enough. No app can stop every one of
          them, but each step below makes your phone a much harder target.
        </Label>
      </View>

      <View style={{ gap: 12 }}>
        {list.items.map((step) => (
          <Surface key={step.id} style={{ padding: 16, gap: 8, borderLeftWidth: 4, borderLeftColor: color(step.status) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon
                name={step.status === 'done' ? 'check' : step.status === 'todo' ? 'alert' : 'shield'}
                size={20}
                color={color(step.status) === colors.divider ? colors.secondary : color(step.status)}
              />
              <Label weight="500" size={15} style={{ flex: 1 }}>
                {step.title}
              </Label>
              <Label size={12} style={{ color: step.status === 'unavailable' ? colors.secondary : color(step.status) }}>
                {label(step.status)}
              </Label>
            </View>
            <Label muted size={13}>
              {step.detail}
            </Label>
            {step.action && step.status !== 'done' ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <View style={{ flexGrow: 1 }}>
                  <Button secondary title={step.action.label} onPress={() => run(step)} />
                </View>
                {step.action.confirm && step.action.settings ? (
                  <View style={{ flexGrow: 1 }}>
                    <Button secondary title="I have done this" onPress={() => void setting(step.action!.confirm!, 'true')} />
                  </View>
                ) : null}
              </View>
            ) : null}
          </Surface>
        ))}
      </View>

      <Label muted size={12}>
        "Check yourself" steps are settings Android does not let apps read; Tessiv trusts your answer. Tessiv cannot see
        inside other apps or stop a flaw in Android itself, which is why updates and restarts matter most.
      </Label>
    </Page>
  );
}
