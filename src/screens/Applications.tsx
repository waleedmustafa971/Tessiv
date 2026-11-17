import React, { useMemo, useState } from 'react';
import { FlatList, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { Routes } from '../models';
import {
  AppSecurityRow,
  Button,
  Chip,
  ChipRow,
  EmptyState,
  Label,
  LoadingState,
  ScreenTitle,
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
  // Each set of choices is one line that scrolls sideways, so the app list starts near the top of the screen.
  const selector = (
    title: string,
    values: string[],
    selected: string,
    change: (v: string) => void,
  ) => (
    <View style={{ gap: 6 }}>
      <Label muted size={12} weight="600">
        {title}
      </Label>
      <ChipRow>
        {values.map((v) => (
          <Chip key={v} label={CHIP_WORDS[v] ?? v} selected={v === selected} onPress={() => change(v)} />
        ))}
      </ChipRow>
    </View>
  );
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 20,
      }}
    >
      <FlatList
        data={apps}
        keyExtractor={(a) => a.packageName}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 14, paddingTop: 20, paddingBottom: 4 }}>
            <ScreenTitle title="Apps" detail="Every app on your phone, and what each one can do." />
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
                paddingVertical: 12,
                paddingHorizontal: 16,
                fontSize: 15,
                borderRadius: 16,
              }}
            />
            {selector('SHOW', ['personal', 'all', 'review', 'high', 'informational', 'trusted'], filter, setFilter)}
            {selector('SORT BY', ['name', 'installed', 'updated', 'risk'], sort, setSort)}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 }}>
              <Label muted size={13} style={{ flex: 1 }}>
                {apps.length} app{apps.length === 1 ? '' : 's'}
              </Label>
              <Button
                secondary
                small
                title={scanning ? 'Checking…' : 'Check again'}
                disabled={scanning}
                onPress={() => {
                  void scan();
                }}
              />
            </View>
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
                  ? 'No matching apps'
                  : 'Check your apps'
              }
              detail={
                data.settings.lastScan
                  ? 'Change the search or filter to see more apps.'
                  : 'Your apps show here after the first check.'
              }
            />
          )
        }
      />
    </View>
  );
}
