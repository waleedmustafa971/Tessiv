import React from 'react';
import NativeSecurity from '../../specs/NativeSecurity';
import {
  Button,
  EmptyState,
  Label,
  Page,
  SectionHeader,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
export default function Network() {
  const { act } = useSecurity();
  return (
    <Page>
      <Label size={32} weight="500">
        Network
      </Label>
      <EmptyState
        title="Monitoring unavailable"
        detail="The local VPN forwarding engine has not been integrated and validated. Tessiv does not create a VPN interface or intercept your traffic in this build."
      />
      <Surface>
        <SettingsRow title="VPN service" value="Unavailable" />
        <SettingsRow title="Traffic statistics" value="Unavailable" />
        <SettingsRow title="Firewall enforcement" value="Unavailable" />
        <SettingsRow title="Destination attribution" value="Unavailable" />
      </Surface>
      <SectionHeader title="Your connection comes first" />
      <Label muted>
        Android generally permits one active VPN per profile. A future
        monitoring mode must ask before replacing an existing VPN and keep
        forwarding entirely on your device.
      </Label>
      <Label muted>
        No packet payloads, passwords, browsing history, or TLS interception are
        collected. Upload analysis and domain blocking require a working network
        engine; no traffic charts or alerts are synthesized.
      </Label>
      <Button
        secondary
        title="Open Android VPN settings"
        onPress={() => {
          void act(() => NativeSecurity.openSettings('vpn'));
        }}
      />
    </Page>
  );
}
