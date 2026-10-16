import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NativeSecurity from '../../specs/NativeSecurity';
import { Button, Label, Logo } from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
const steps = [
  [
    'Know what is happening on your phone.',
    'Tessiv checks your apps and settings, finds spyware and fake apps, and explains everything in plain words.',
  ],
  [
    'Your data stays on your phone.',
    'There is no Tessiv account and no server. Everything is checked on this phone, and nothing about you is sent anywhere.',
  ],
  [
    'Honest about what it can see.',
    'Tessiv shows which apps can use your camera, microphone and location. Android does not let any app see when others actually use them, so Tessiv never pretends to.',
  ],
  [
    'You stay in control.',
    'Tessiv never records sound, video or your screen. It asks for extra permission only when you use a feature that needs it, and tells you why.',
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
                title="Check my phone"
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
                title="Not now"
                disabled={busy}
                onPress={() => {
                  void finish(false);
                }}
              />
              <Label muted size={12}>
                Website watch, automatic checks and the AI helper stay off until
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
