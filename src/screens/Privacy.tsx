import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { InstalledApplication, Routes } from '../models';
import {
  AccessBadge,
  AppIcon,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  Label,
  ScreenTitle,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import {
  ACCESS_TYPES,
  accessCounts,
  accessState,
  specialAccessScanned,
} from '../core/security.cjs';

const order = { allowed: 0, unavailable: 1, denied: 2 } as const;
export default function Privacy() {
  const { data, colors, act } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [selected, setSelected] = useState('CAMERA');
  const type = ACCESS_TYPES.find((t) => t.id === selected)!;
  const apps = data.apps
    .map((a) => ({ app: a, state: accessState(a, selected) }))
    .filter((x): x is { app: InstalledApplication; state: 'allowed' | 'denied' | 'unavailable' } => x.state !== null)
    .sort((a, b) => order[a.state] - order[b.state] || a.app.name.localeCompare(b.app.name));
  const counts = accessCounts(data.apps, selected);
  const needsRescan =
    data.apps.length > 0 && type.kind === 'special' && !specialAccessScanned(data.apps);
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 20,
      }}
    >
      <FlatList
        data={needsRescan ? [] : apps}
        keyExtractor={(x) => x.app.packageName}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingTop: 20, paddingBottom: 8 }}>
            <ScreenTitle
              title="Privacy"
              detail="Which apps can use your camera, microphone, location and other sensitive parts of your phone, as of the last check."
            />
            <ChipRow>
              {ACCESS_TYPES.map((t) => {
                const n = accessCounts(data.apps, t.id).allowed;
                return (
                  <Chip
                    key={t.id}
                    label={data.settings.lastScan ? `${t.label} · ${n}` : t.label}
                    selected={t.id === selected}
                    onPress={() => setSelected(t.id)}
                  />
                );
              })}
            </ChipRow>
            <View style={{ gap: 4 }}>
              <Label size={20} weight="600">
                {type.label}
              </Label>
              <Label muted size={13}>
                {type.detail}
              </Label>
              {needsRescan ? null : (
                <Label muted size={12}>
                  {counts.allowed} allowed · {counts.denied} requested but not
                  allowed
                  {counts.unavailable ? ` · ${counts.unavailable} unknown` : ''}
                </Label>
              )}
            </View>
            <Button
              secondary
              small
              title={`Manage ${type.label.toLowerCase()} in Android`}
              onPress={() => {
                void act(() => NativeSecurity.openSettings(type.settings));
              }}
            />
            {type.kind === 'permission' ? (
              <Label muted size={12}>
                Android's own Privacy dashboard shows when apps recently used
                the camera or microphone. Tessiv can't see that, and never
                records sound or video.
              </Label>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              nav.navigate('AppDetails', { packageName: item.app.packageName })
            }
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.divider,
            }}
          >
            <AppIcon packageName={item.app.packageName} name={item.app.name} size={40} />
            <View style={{ flex: 1, gap: 1 }}>
              <Label weight="500">{item.app.name}</Label>
              <Label muted size={12}>
                {data.trusted.includes(item.app.packageName)
                  ? 'Trusted by you'
                  : item.app.system
                    ? 'Came with the phone'
                    : 'Installed by you'}
              </Label>
            </View>
            <AccessBadge state={item.state} />
          </Pressable>
        )}
        ListEmptyComponent={
          <EmptyState
            title={
              !data.settings.lastScan
                ? 'Check your apps first'
                : needsRescan
                  ? 'Check your apps again to see this'
                  : 'No app requests this'
            }
            detail={
              needsRescan
                ? 'Your last check was made by an older Tessiv. Tap "Check my phone" on Home.'
                : 'Only what Tessiv really found shows here.'
            }
          />
        }
      />
    </View>
  );
}
