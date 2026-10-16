import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { InstalledApplication, Routes } from '../models';
import {
  AccessBadge,
  Button,
  Chip,
  EmptyState,
  Label,
  SectionHeader,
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
        paddingHorizontal: 24,
      }}
    >
      <FlatList
        data={needsRescan ? [] : apps}
        keyExtractor={(x) => x.app.packageName}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 18, paddingTop: 24, paddingBottom: 16 }}>
            <Label size={32} weight="500">
              Privacy
            </Label>
            <SectionHeader
              title="Who can access what"
              detail="Which apps can use your camera, microphone, location and other sensitive parts of your phone, as of the last check."
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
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
            </View>
            <View style={{ gap: 6 }}>
              <Label size={18} weight="500">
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
              paddingVertical: 16,
              borderBottomWidth: 0.5,
              borderBottomColor: colors.divider,
              gap: 4,
            }}
          >
            <Label weight="500">{item.app.name}</Label>
            <AccessBadge state={item.state} />
            <Label muted size={12}>
              {data.trusted.includes(item.app.packageName)
                ? 'Trusted by you'
                : item.app.system
                  ? `${item.app.packageName} · system`
                  : item.app.packageName}
            </Label>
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
