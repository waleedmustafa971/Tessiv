import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import type { StorageFile } from '../models';
import {
  Button,
  ConfirmationSheet,
  EmptyState,
  Label,
  LoadingState,
  SectionHeader,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { formatBytes } from '../core/security.cjs';
export default function Storage() {
  const { colors, act, refresh } = useSecurity();
  const [files, setFiles] = useState<StorageFile[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState('all');
  const [report, setReport] = useState('');
  const chosen = files.filter((f) => selected.has(f.uri));
  const size = chosen.reduce((sum, f) => sum + f.size, 0);
  const visible = useMemo(
    () =>
      files
        .filter(
          (f) =>
            filter === 'all' ||
            (filter === 'large' && f.size >= 100 * 1024 * 1024) ||
            (filter === 'duplicates' && f.duplicate) ||
            (filter === 'apk' && f.apk),
        )
        .sort((a, b) => b.size - a.size),
    [files, filter],
  );
  async function pick() {
    setBusy(true);
    const result = await act(() => NativeSecurity.pickFolder());
    if (result) {
      const parsed = JSON.parse(result);
      if (!parsed.cancelled) {
        setFiles(parsed.files);
        setSelected(new Set());
        setReport('');
        setNotice(
          `${parsed.truncated ? 'Limited to 500 files / 6 nested levels. ' : ''}${parsed.duplicateScope}`,
        );
      }
    }
    setBusy(false);
  }
  async function remove() {
    setBusy(true);
    const result = await act(() =>
      NativeSecurity.deleteFiles(JSON.stringify([...selected])),
    );
    if (result) {
      const parsed = JSON.parse(result) as {
        recovered: number;
        results: { uri: string; deleted: boolean; message: string }[];
      };
      const deleted = new Set(
        parsed.results.filter((r) => r.deleted).map((r) => r.uri),
      );
      setFiles((old) => old.filter((f) => !deleted.has(f.uri)));
      setSelected(new Set());
      setReport(
        `Recovered ${formatBytes(parsed.recovered)}. ${deleted.size} deleted, ${parsed.results.length - deleted.size} not deleted. ${parsed.results
          .filter((r) => !r.deleted)
          .map(
            (r) => files.find((f) => f.uri === r.uri)?.name + ': ' + r.message,
          )
          .join('\n')}`,
      );
      await refresh();
    }
    setBusy(false);
    setConfirm(false);
  }
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingHorizontal: 24,
      }}
    >
      <FlatList
        data={visible}
        keyExtractor={(f) => f.uri}
        contentContainerStyle={{ paddingBottom: 32 }}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingTop: 24, paddingBottom: 12 }}>
            <Label size={30} weight="500">
              Make room, deliberately.
            </Label>
            <Label muted>
              Choose a folder in Android's file picker. Tessiv only inspects
              accessible files in that folder and never clears other
              applications' private caches.
            </Label>
            <Button
              title={busy ? 'Working…' : 'Choose folder'}
              disabled={busy}
              onPress={() => {
                void pick();
              }}
            />
            {notice ? (
              <Label muted size={12}>
                {notice}
              </Label>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {['all', 'large', 'duplicates', 'apk'].map((f) => (
                <Pressable
                  key={f}
                  accessibilityRole="button"
                  accessibilityState={{ selected: f === filter }}
                  onPress={() => setFilter(f)}
                  style={{
                    padding: 10,
                    borderWidth: 1,
                    borderColor: f === filter ? colors.accent : colors.divider,
                    borderRadius: 6,
                  }}
                >
                  <Label size={12}>
                    {f === 'large'
                      ? '≥ 100 MB'
                      : f === 'apk'
                        ? 'App files'
                        : f[0].toUpperCase() + f.slice(1)}
                  </Label>
                </Pressable>
              ))}
            </View>
            <SectionHeader
              title={`${chosen.length} selected · ${formatBytes(size)}`}
              detail="No files are selected automatically."
            />
            <Button
              title="Review selected files"
              disabled={chosen.length === 0 || busy}
              onPress={() => setConfirm(true)}
            />
            {report ? <Label>{report}</Label> : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{
              checked: selected.has(item.uri),
              disabled: busy,
            }}
            disabled={busy}
            onPress={() =>
              setSelected((old) => {
                const next = new Set(old);
                if (next.has(item.uri)) next.delete(item.uri);
                else next.add(item.uri);
                return next;
              })
            }
            style={{
              paddingVertical: 16,
              borderBottomWidth: 0.5,
              borderBottomColor: colors.divider,
              flexDirection: 'row',
              gap: 12,
            }}
          >
            <View
              style={{
                width: 22,
                height: 22,
                borderWidth: 1,
                borderColor: colors.accent,
                backgroundColor: selected.has(item.uri)
                  ? colors.accent
                  : 'transparent',
                borderRadius: 4,
              }}
            />
            <View style={{ flex: 1, gap: 3 }}>
              <Label>{item.name}</Label>
              <Label muted size={12}>
                {formatBytes(item.size)}
                {item.duplicate ? ' · SHA-256 duplicate' : ''}
                {item.apk ? ' · app file' : ''}
              </Label>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          busy ? (
            <LoadingState title="Inspecting selected folder…" />
          ) : (
            <EmptyState
              title="No accessible files shown"
              detail="Choose a folder, or change the filter. Scoped storage may restrict Downloads and protected locations."
            />
          )
        }
      />
      <ConfirmationSheet
        visible={confirm}
        title="Delete these files?"
        detail={`${chosen.length} selected files · ${formatBytes(size)} potentially recovered. Deletion may be permanent. Providers can reject individual deletions; actual results will be reported.`}
        busy={busy}
        onClose={() => setConfirm(false)}
        onConfirm={() => {
          void remove();
        }}
        confirmTitle="Delete selected files"
      >
        <ScrollView style={{ maxHeight: 200 }}>
          {chosen.map((f) => (
            <View key={f.uri} style={{ paddingVertical: 6 }}>
              <Label size={13}>{f.name}</Label>
              <Label muted size={11}>
                {formatBytes(f.size)}
              </Label>
            </View>
          ))}
        </ScrollView>
      </ConfirmationSheet>
    </View>
  );
}
