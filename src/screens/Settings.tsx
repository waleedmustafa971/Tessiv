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
  const set = (key: string, value: string) => {
    void setting(key, value);
  };
  const open = (target: string) => {
    void act(() => NativeSecurity.openSettings(target));
  };
  async function notifications(value: boolean) {
    if (value && Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return;
    }
    await setting('notifyApplications', String(value));
    await refresh();
  }
  return (
    <Page>
      <SectionHeader title="Monitoring" />
      <Surface>
        <SettingsRow
          title="Network monitoring"
          detail="Unavailable: forwarding engine incomplete"
          value="Off"
        />
        <SettingsRow
          title="Background operation"
          detail="No continuous monitoring service runs in this build."
        />
        <SettingsRow
          title="Android battery settings"
          detail="Review HyperOS behavior without disabling unrelated protections."
          onPress={() => open('battery')}
        />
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
          title="Clear event and network history"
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
          title="Firewall rules"
          detail="Unavailable until real enforcement is validated."
          value="Inactive"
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
        <SettingsRow title="VPN state" value="Unavailable" />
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
