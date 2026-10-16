import React, { useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import type { Routes } from '../models';
import {
  ActivityTimeline,
  Button,
  EmptyState,
  Label,
  Page,
  Surface,
  SettingsRow,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { eventMatches } from '../core/security.cjs';
export default function Activity() {
  const { data, colors } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [filter, setFilter] = useState('all');
  const events = data.events.filter((e) => eventMatches(e, filter));
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 24,
      }}
    >
      <FlatList
        data={events}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingTop: 24 }}>
            <Label size={32} weight="500">
              Activity
            </Label>
            <Label muted>What Tessiv noticed and did, kept only on your phone.</Label>
            {data.settings.aiEnabled === 'true' ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Button secondary title="Summarize today" onPress={() => nav.navigate('AskTessiv', { task: 'summary', days: 1 })} />
                </View>
                <View style={{ flex: 1 }}>
                  <Button secondary title="Summarize week" onPress={() => nav.navigate('AskTessiv', { task: 'summary', days: 7 })} />
                </View>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[
                'all',
                'critical',
                'warning',
                'network',
                'applications',
                'privacy',
                'system',
              ].map((f) => (
                <Pressable
                  key={f}
                  accessibilityRole="button"
                  accessibilityState={{ selected: f === filter }}
                  onPress={() => setFilter(f)}
                  style={{
                    padding: 8,
                    borderWidth: 1,
                    borderColor: f === filter ? colors.accent : colors.divider,
                    borderRadius: 6,
                  }}
                >
                  <Label size={12}>{({ all: 'All', critical: 'Urgent', warning: 'Worth a look', network: 'Internet', applications: 'Apps', privacy: 'Privacy', system: 'Phone' } as Record<string, string>)[f]}</Label>
                </Pressable>
              ))}
            </View>
            <Label muted size={12}>
              Shows the 500 most recent entries. Choose how long to keep them in
              Settings.
            </Label>
          </View>
        }
        renderItem={({ item }) => (
          <ActivityTimeline
            event={item}
            onPress={() => nav.navigate('EventDetails', { id: item.id })}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            title="Nothing here yet"
            detail="Entries appear when Tessiv does something or notices a change. Tessiv never makes entries up."
          />
        }
      />
    </View>
  );
}
export function EventDetails({
  route,
}: NativeStackScreenProps<Routes, 'EventDetails'>) {
  const { data } = useSecurity();
  const e = data.events.find((item) => item.id === route.params.id);
  return (
    <Page>
      {e ? (
        <>
          <Label size={28} weight="500">
            {e.title}
          </Label>
          <Label muted>{e.detail}</Label>
          <Surface>
            <SettingsRow
              title="When"
              detail={new Date(e.time).toLocaleString()}
            />
            <SettingsRow title="About" value={({ network: 'Internet', applications: 'Apps', privacy: 'Privacy', system: 'Phone' } as Record<string, string>)[e.category] ?? e.category} />
            <SettingsRow title="How important" value={e.severity === 'danger' ? 'Urgent' : e.severity === 'warning' ? 'Worth a look' : 'For your information'} />
          </Surface>
          <Label muted size={12}>
            This describes something Tessiv noticed or did. A warning is a reason
            to look, not proof that anything was stolen or that an app is harmful.
          </Label>
        </>
      ) : (
        <EmptyState
          title="Entry not found"
          detail="It may have been deleted or cleared."
        />
      )}
    </Page>
  );
}
