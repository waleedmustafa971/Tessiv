import React, { useState } from 'react';
import { PermissionsAndroid, Platform, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { Routes } from '../models';
import {
  Button,
  ConfirmationSheet,
  Label,
  Logo,
  Page,
  SectionHeader,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
export default function Settings() {
  const { colors, data, caps, setting, act, refresh } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [clear, setClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const watch = data.settings.backgroundWatch ?? 'off';
  const set = (key: string, value: string) => {
    void setting(key, value);
  };
  const open = (target: string) => {
    void act(() => NativeSecurity.openSettings(target));
  };
  async function notifications(value: boolean, key = 'notifyApplications') {
    if (value && Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return;
    }
    await setting(key, String(value));
    await refresh();
  }
  return (
    <Page>
      <SectionHeader title="Monitoring" />
      <Surface>
        <SettingsRow
          title="DNS monitor"
          detail="Start, stop and manage rules on the Network tab."
          onPress={() => nav.navigate('Main', { screen: 'Network' } as never)}
        />
        <SettingsRow
          title="Background watch"
          detail="Periodically compares apps, permissions, special access and device checks, and records what changed. Android and HyperOS decide exact timing and may delay checks to save battery."
          value={watch === 'off' ? 'Off' : `Every ${watch}h`}
        />
        <View style={{ flexDirection: 'row', gap: 8, padding: 16, flexWrap: 'wrap' }}>
          {(['off', '1', '6', '24'] as const).map((v) => (
            <View key={v} style={{ minWidth: 64 }}>
              <Button
                title={v === 'off' ? 'Off' : `${v}h`}
                secondary={watch !== v}
                onPress={() => set('backgroundWatch', v)}
              />
            </View>
          ))}
        </View>
        {watch !== 'off' ? (
          <SettingsRow
            title="Last background check"
            value={
              data.settings.lastBackgroundCheck
                ? new Date(Number(data.settings.lastBackgroundCheck)).toLocaleString()
                : 'Not run yet'
            }
          />
        ) : null}
        <SettingsRow
          title="Android battery settings"
          detail="If background checks never run, allow Tessiv to run without battery restrictions."
          onPress={() => open('battery')}
        />
      </Surface>
      <SectionHeader
        title="AI Security Analyst"
        detail="Optional on-device AI that explains Tessiv's findings. It never decides what is risky."
      />
      <Surface>
        <SettingsRow
          title="AI Security Analyst"
          detail="Model, download, memory and privacy"
          value={data.settings.aiEnabled === 'true' ? 'On' : 'Off'}
          onPress={() => nav.navigate('AiAnalyst')}
        />
        {data.settings.aiEnabled === 'true' ? (
          <SettingsRow title="Ask Tessiv" detail="Chat about your device's findings" onPress={() => nav.navigate('AskTessiv')} />
        ) : null}
      </Surface>
      <SectionHeader title="Notifications" />
      <Surface>
        <SettingsRow
          title="Application review"
          detail="One coalesced notification after a scan with review findings."
          switchValue={data.settings.notifyApplications === 'true'}
          onSwitch={(value) => {
            void act(() => notifications(value));
          }}
        />
        <SettingsRow
          title="Observed changes"
          detail="One coalesced notification when a background check finds new apps, access changes or device setting changes. Routine app updates stay silent."
          switchValue={data.settings.notifyChanges === 'true'}
          onSwitch={(value) => {
            void act(() => notifications(value, 'notifyChanges'));
          }}
        />
        <SettingsRow
          title="Quiet hours"
          detail="Suppress scan alerts from 22:00 to 07:00, local device time."
          switchValue={data.settings.quietHours === 'true'}
          onSwitch={(v) => set('quietHours', String(v))}
        />
        <SettingsRow
          title="Android notification settings"
          value={caps?.notifications ? 'Enabled' : 'Unavailable / disabled'}
          onPress={() => open('notifications')}
        />
      </Surface>
      <SectionHeader title="Privacy" />
      <Surface>
        <SettingsRow title="Processing" value="Local only" />
        <SettingsRow
          title="Event retention"
          value={`${data.settings.retention ?? '30'} days`}
        />
        <View
          style={{
            flexDirection: 'row',
            gap: 8,
            padding: 16,
            flexWrap: 'wrap',
          }}
        >
          {['1', '7', '30', '90'].map((days) => (
            <View key={days} style={{ minWidth: 58 }}>
              <Button
                title={`${days}d`}
                secondary={(data.settings.retention ?? '30') !== days}
                onPress={() => set('retention', days)}
              />
            </View>
          ))}
        </View>
        <SettingsRow
          title="Trusted applications"
          value={`${data.trusted.length}`}
          detail="Change trust in application details."
        />
        <SettingsRow
          title="Clear event and DNS history"
          onPress={() => setClear(true)}
        />
      </Surface>
      <SectionHeader title="Security" />
      <Surface>
        <SettingsRow
          title="Scan preferences"
          detail="All visible packages; personal-app filter is available in Applications."
        />
        <SettingsRow
          title="Threat signatures"
          value="0 installed"
          detail="Version 1 schema. No fictitious signatures or automatic downloads."
        />
        <SettingsRow
          title="DNS rules"
          detail="Refuse lookups for domains or whole apps while the DNS monitor runs. Manage them on the Network tab."
        />
        <SettingsRow
          title="Connection firewall"
          detail="Blocking by IP address or connection requires a full forwarding engine, which is not built yet."
          value="Unavailable"
        />
      </Surface>
      <SectionHeader title="Appearance" />
      <Surface>
        {['system', 'light', 'dark'].map((theme) => (
          <SettingsRow
            key={theme}
            title={
              theme === 'system'
                ? 'System default'
                : theme[0].toUpperCase() + theme.slice(1)
            }
            value={
              (data.settings.theme ?? 'system') === theme ? 'Selected' : ''
            }
            onPress={() => set('theme', theme)}
          />
        ))}
        <SettingsRow
          title="Reduced motion"
          detail="System accessibility preference is always respected."
          switchValue={data.settings.reducedMotion === 'true'}
          onSwitch={(v) => set('reducedMotion', String(v))}
        />
      </Surface>
      <SectionHeader title="Advanced" />
      <Surface>
        <SettingsRow
          title="Native module"
          value={caps ? 'Connected' : 'Unavailable'}
        />
        <SettingsRow
          title="Capability level"
          value={caps?.mode ?? 'Unavailable'}
        />
        <SettingsRow
          title="Device"
          detail={
            caps
              ? `${caps.manufacturer} ${caps.model} · Android ${caps.android} · API ${caps.api}`
              : 'Not detected'
          }
        />
        <SettingsRow
          title="VPN mode"
          detail="DNS-only: just Tessiv's private resolver address is routed through the VPN."
        />
        {Object.entries(caps?.advanced ?? {}).map(([mode, state]) => (
          <SettingsRow key={mode} title={mode} detail={state} />
        ))}
        <SettingsRow
          title="Export diagnostics"
          detail="Save device/build capability metadata through Android. No app inventory or event logs."
          onPress={() => {
            void act(() => NativeSecurity.exportDiagnostics());
          }}
        />
      </Surface>
      <SectionHeader title="About" />
      <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
        <Logo size={52} />
        <View>
          <Label size={25} weight="500">
            Tessiv
          </Label>
          <Label muted size={12}>
            Version 0.1.0 · Build 1
          </Label>
        </View>
      </View>
      <Label muted>No account. No advertisements. No analytics SDK.</Label>
      <Button
        secondary
        title="Open-source licenses"
        onPress={() => nav.navigate('Licenses')}
      />
      <ConfirmationSheet
        visible={clear}
        title="Clear local history?"
        detail="Removes retained events, network connections and traffic samples. Application audits, preferences and trusted classifications remain."
        busy={clearing}
        confirmTitle="Clear history"
        onClose={() => setClear(false)}
        onConfirm={() => {
          setClearing(true);
          void act(() => NativeSecurity.clearHistory()).then(async () => {
            await refresh();
            setClearing(false);
            setClear(false);
          });
        }}
      />
    </Page>
  );
}
export function Licenses() {
  return (
    <Page>
      <Label size={27} weight="500">
        Built on open source
      </Label>
      <Label muted>
        Exact versions are pinned in package.json. Complete license texts are
        included in THIRD_PARTY_NOTICES.md and this app.
      </Label>
      {[
        ['React / React Native', 'MIT · Meta Platforms'],
        ['React Navigation', 'MIT · React Navigation contributors'],
        ['Reanimated / Worklets / Gesture Handler', 'MIT · Software Mansion'],
        ['React Native SVG', 'MIT · React Native SVG contributors'],
        ['Safe Area Context / Screens', 'MIT · library contributors'],
        ['AndroidX', 'Apache 2.0 · Android Open Source Project'],
        ['Kotlin', 'Apache 2.0 · JetBrains'],
        ['Hermes', 'MIT · Meta Platforms'],
        ['LiteRT-LM', 'Apache 2.0 · The LiteRT-LM Authors'],
        ['ZXing (QR codes)', 'Apache 2.0 · ZXing authors'],
        ['Tesseract OCR / Tesseract4Android', 'Apache 2.0 · Tesseract contributors, Adaptech; with Leptonica, libjpeg-turbo and libpng'],
        ['Public Suffix List', 'MPL 2.0 · Mozilla Foundation and contributors'],
        ['Echap stalkerware indicators', 'CC BY 4.0 · Echap and contributors · converted for Tessiv'],
      ].map(([title, detail]) => (
        <View key={title} style={{ paddingVertical: 10 }}>
          <Label weight="500">{title}</Label>
          <Label muted size={13}>
            {detail}
          </Label>
        </View>
      ))}
      <Label muted size={11}>
        {require('../../assets/licenses.json').text}
      </Label>
    </Page>
  );
}
