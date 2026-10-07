import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { Routes } from '../models';
import {
  Button,
  EmptyState,
  Label,
  PermissionBadge,
  SectionHeader,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
export default function Privacy() {
  const { data, colors, act } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [sensor, setSensor] = useState('CAMERA');
  const permission = `android.permission.${sensor}`;
  const apps = data.apps.filter((a) =>
    a.permissions.some((p) => p.name === permission),
  );
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 24,
      }}
    >
      <FlatList
        data={apps}
        keyExtractor={(a) => a.packageName}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 18, paddingTop: 24, paddingBottom: 16 }}>
            <Label size={32} weight="500">
              Privacy
            </Label>
            <SectionHeader
              title="Permission visibility"
              detail="Understand which applications request sensitive access."
            />
            <Label muted>
              Real-time sensor monitoring requires additional system access.
              STANDARD mode cannot read reliable system-wide microphone or
              camera events. Tessiv never records audio or video.
            </Label>
            <Button
              title="Open Android privacy settings"
              onPress={() => {
                void act(() => NativeSecurity.openSettings('privacy'));
              }}
            />
            <Label muted size={12}>
              Choose Privacy Dashboard in Android settings. HyperOS may use a
              different entry; unsupported links fall back to system settings.
            </Label>
            <Button
              secondary
              title="Review Android permission settings"
              onPress={() => {
                void act(() => NativeSecurity.openSettings('permissions'));
              }}
            />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              {['CAMERA', 'RECORD_AUDIO'].map((v) => (
                <Pressable
                  key={v}
                  accessibilityRole="button"
                  accessibilityState={{ selected: v === sensor }}
                  onPress={() => setSensor(v)}
                  style={{
                    padding: 12,
                    borderWidth: 1,
                    borderColor: v === sensor ? colors.accent : colors.divider,
                    borderRadius: 8,
                  }}
                >
                  <Label size={13}>
                    {v === 'CAMERA' ? 'Camera' : 'Microphone'}
                  </Label>
                </Pressable>
              ))}
            </View>
            <Label muted size={12}>
              {apps.length} applications request this permission. Access events
              are unavailable.
            </Label>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              nav.navigate('AppDetails', { packageName: item.packageName })
            }
            style={{
              paddingVertical: 16,
              borderBottomWidth: 0.5,
              borderBottomColor: colors.divider,
              gap: 4,
            }}
          >
            <Label weight="500">{item.name}</Label>
            <PermissionBadge
              granted={
                item.permissions.find((p) => p.name === permission)?.granted ??
                false
              }
            />
            <Label muted size={12}>
              {data.trusted.includes(item.packageName)
                ? 'Trusted by you'
                : item.packageName}
            </Label>
          </Pressable>
        )}
        ListEmptyComponent={
          <EmptyState
            title={
              data.settings.lastScan
                ? 'No requesting applications found'
                : 'Audit applications first'
            }
            detail="Only real scan results appear here. Android settings remain available."
          />
        }
      />
    </View>
  );
}
