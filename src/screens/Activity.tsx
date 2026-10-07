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
            <Label muted>Observed actions, stored only on your device.</Label>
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
                  <Label size={12}>{f[0].toUpperCase() + f.slice(1)}</Label>
                </Pressable>
              ))}
            </View>
            <Label muted size={12}>
              Showing up to 500 recent events. Retention is configurable in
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
            title="Nothing recorded here"
            detail="Events appear only when Tessiv performs an action or observes a supported change. Unavailable monitoring modes generate no fabricated events."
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
              title="Observed at"
              detail={new Date(e.time).toLocaleString()}
            />
            <SettingsRow title="Category" value={e.category} />
            <SettingsRow title="Severity" value={e.severity} />
          </Surface>
          <Label muted size={12}>
            This record describes an observation or action. Heuristic warnings
            do not establish data theft or malware.
          </Label>
        </>
      ) : (
        <EmptyState
          title="Event unavailable"
          detail="This event may have expired or been cleared."
        />
      )}
    </Page>
  );
}
