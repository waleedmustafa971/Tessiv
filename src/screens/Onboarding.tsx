import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NativeSecurity from '../../specs/NativeSecurity';
import { Button, Label, Logo } from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
const steps = [
  [
    'Understand what’s happening on your device.',
    'Tessiv brings application capabilities, privacy audits and observed security activity into a clear, local view.',
  ],
  [
    'Your network stays yours.',
    'Future monitoring uses a local Android VPN, without remote servers or TLS interception. Only one VPN usually runs per profile. Network monitoring is unavailable in this build; it will never take over your connection.',
  ],
  [
    'Visibility, with honest limits.',
    'Audit applications and their camera and microphone permissions. Android protects system-wide sensor activity; STANDARD mode cannot read it. Android’s Privacy Dashboard remains the source for those events.',
  ],
  [
    'Start with what you need.',
    'Tessiv never records audio, video or your screen. Extra access is optional and asked for only when you use the feature that needs it: Usage access for data and cache sizes, the DNS monitor’s VPN, notifications, and automatic cache cleaning.',
  ],
];
export default function Onboarding() {
  const { colors, setting, scan, act } = useSecurity();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  async function finish(audit: boolean) {
    setBusy(true);
    await setting('onboarded', 'true');
    if (audit) await scan();
    setBusy(false);
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flex: 1,
          padding: 28,
          justifyContent: 'space-between',
          gap: 24,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Logo size={38} />
          <Label size={22} weight="500">
            Tessiv
          </Label>
        </View>
        <View style={{ gap: 24 }}>
          <Label muted size={12}>
            0{step + 1} / 04
          </Label>
          <Label size={37} weight="500">
            {steps[step][0]}
          </Label>
          <Label muted size={16}>
            {steps[step][1]}
          </Label>
        </View>
        <View style={{ gap: 12 }}>
          {step < 3 ? (
            <Button title="Continue" onPress={() => setStep((s) => s + 1)} />
          ) : (
            <>
              <Button
                title="Run first application audit"
                disabled={busy}
                onPress={() => {
                  void finish(true);
                }}
              />
              <Button
                secondary
                title="Review Android permissions"
                onPress={() => {
                  void act(() => NativeSecurity.openSettings('permissions'));
                }}
              />
              <Button
                secondary
                title="Continue Without Audit"
                disabled={busy}
                onPress={() => {
                  void finish(false);
                }}
              />
              <Label muted size={12}>
                The DNS monitor, background watch and AI analyst are off until
                you turn them on.
              </Label>
            </>
          )}
          {step > 0 && step < 3 ? (
            <Button
              title="Back"
              secondary
              onPress={() => setStep((s) => s - 1)}
            />
          ) : null}
        </View>
      </View>
    </SafeAreaView>
  );
}
