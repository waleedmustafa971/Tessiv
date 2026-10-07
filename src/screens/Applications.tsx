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
          <Label size={12}>{v[0].toUpperCase() + v.slice(1)}</Label>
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
            <Label muted>Explainable signals from real package metadata.</Label>
            <TextInput
              accessibilityLabel="Search applications"
              placeholder="Search name or package"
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
              title={scanning ? 'Scanning…' : 'Run application audit'}
              disabled={scanning}
              onPress={() => {
                void scan();
              }}
            />
            <Label muted size={12}>
              {apps.length} shown · requested and granted permissions
              distinguished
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
                  : 'Run your first audit'
              }
              detail={
                data.settings.lastScan
                  ? 'Change the search or filter to see more applications.'
                  : 'The application list stays empty until PackageManager returns real device data.'
              }
            />
          )
        }
      />
    </View>
  );
}
