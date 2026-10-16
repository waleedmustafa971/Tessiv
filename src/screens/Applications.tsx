import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Routes } from '../models';
import {
  AppSecurityRow,
  Button,
  EmptyState,
  Label,
  LoadingState,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { reviewCount, appPriority, priorityRank } from '../core/security.cjs';
export default function Applications() {
  const { colors, data, scanning, scan } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('personal');
  const [sort, setSort] = useState('name');
  const apps = useMemo(
    () =>
      data.apps
        .filter(
          (a) =>
            (filter !== 'personal' || !a.system) &&
            (filter !== 'review' ||
              (reviewCount(a) > 0 &&
                !data.trusted.includes(a.packageName))) &&
            (!['high','informational','trusted'].includes(filter) || appPriority(a,data.trusted) === filter) &&
            (a.name.toLowerCase().includes(query.toLowerCase()) ||
              a.packageName.includes(query.toLowerCase())),
        )
        .sort((a, b) =>
          sort === 'installed'
            ? b.firstInstall - a.firstInstall
            : sort === 'updated'
              ? b.lastUpdate - a.lastUpdate
              : sort === 'risk'
                ? priorityRank(b,data.trusted) - priorityRank(a,data.trusted)
                : a.name.localeCompare(b.name),
        ),
    [data, query, filter, sort],
  );
  // Plain names for the filter and sort choices.
  const CHIP_WORDS: Record<string, string> = {
    personal: 'My apps', all: 'All apps', review: 'Need a look', high: 'Check soon', informational: 'Good to know',
    trusted: 'Trusted', name: 'A to Z', installed: 'Newest', updated: 'Recently updated', risk: 'Most important first',
  };
  const selector = (
    values: string[],
    selected: string,
    change: (v: string) => void,
  ) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {values.map((v) => (
        <Pressable
          key={v}
          accessibilityRole="button"
          accessibilityState={{ selected: v === selected }}
          onPress={() => change(v)}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 12,
            borderWidth: 1,
            borderColor: v === selected ? colors.accent : colors.divider,
            borderRadius: 7,
          }}
        >
          <Label size={12}>{CHIP_WORDS[v] ?? v}</Label>
        </Pressable>
      ))}
    </View>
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
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingTop: 24, paddingBottom: 8 }}>
            <Label size={32} weight="500">
              Applications
            </Label>
            <Label muted>Every app on your phone, and what each one can do.</Label>
            <TextInput
              accessibilityLabel="Search applications"
              placeholder="Search apps"
              placeholderTextColor={colors.secondary}
              value={query}
              onChangeText={setQuery}
              style={{
                color: colors.text,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.divider,
                padding: 14,
                borderRadius: 8,
              }}
            />
            {selector(['personal', 'all', 'review', 'high', 'informational', 'trusted'], filter, setFilter)}
            {selector(['name', 'installed', 'updated', 'risk'], sort, setSort)}
            <Button
              title={scanning ? 'Checking apps…' : 'Check my apps'}
              disabled={scanning}
              onPress={() => {
                void scan();
              }}
            />
            <Label muted size={12}>
              {apps.length} shown · "can ask for" and "allowed" are kept apart
            </Label>
          </View>
        }
        renderItem={({ item }) => (
          <AppSecurityRow
            name={item.name}
            packageName={item.packageName}
            count={reviewCount(item)}
            informational={item.findings.filter(f => f.severity === 'neutral').length}
            trusted={data.trusted.includes(item.packageName)}
            onPress={() =>
              nav.navigate('AppDetails', { packageName: item.packageName })
            }
          />
        )}
        ListEmptyComponent={
          scanning ? (
            <LoadingState />
          ) : (
            <EmptyState
              title={
                data.settings.lastScan
                  ? 'No matching applications'
                  : 'Check your apps'
              }
              detail={
                data.settings.lastScan
                  ? 'Change the search or filter to see more applications.'
                  : 'Your apps show here after the first check.'
              }
            />
          )
        }
      />
    </View>
  );
}
