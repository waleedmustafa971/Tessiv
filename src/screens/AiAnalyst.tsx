import React, { useState } from 'react';
import { Linking, TextInput, View } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';
import {
  Button,
  Chip,
  ConfirmationSheet,
  Label,
  Page,
  SectionHeader,
  SecurityAlert,
  SettingsRow,
  Surface,
} from '../components/ui';
import { useSecurity } from '../state/SecurityProvider';
import { useAiStatus } from '../state/useAi';
import { formatBytes } from '../core/security.cjs';

export default function AiAnalyst() {
  const { act, setting, colors } = useSecurity();
  const { status, refresh } = useAiStatus(1500);
  const [tokenSheet, setTokenSheet] = useState(false);
  const [token, setToken] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const enable = async (value: boolean) => {
    await setting('aiEnabled', String(value));
    await refresh();
  };
  const download = async () => {
    const raw = await act(() => NativeSecurity.aiDownload(token));
    // The token lives only in this screen's memory and the running download; it is cleared immediately.
    setToken('');
    setTokenSheet(false);
    const result = raw ? JSON.parse(raw).result : null;
    setNotice(result && result !== 'started' && result !== 'running' ? result : null);
    await refresh();
  };
  const importFile = async () => {
    const raw = await act(() => NativeSecurity.aiImport());
    if (raw) {
      const r = JSON.parse(raw);
      if (r.result === 'imported')
        setNotice(r.matchesCatalog ? 'Model imported.' : 'Imported. Its size differs from the published Gemma 3 1B int4 file, so it may not load.');
    }
    await refresh();
  };

  if (!status) return <Page><Label muted>Reading AI status…</Label></Page>;
  const m = status.model;
  const d = status.download;
  const engine = status.engine.state;

  return (
    <Page>
      <View style={{ gap: 6 }}>
        <Label size={30} weight="500">
          AI Security Analyst
        </Label>
        <Label muted size={13}>
          Optional. Explains Tessiv's findings in plain language using a model that runs entirely on this phone. It never decides what is risky; Tessiv's rules do.
        </Label>
      </View>
      <Surface>
        <SettingsRow
          title="Use AI Security Analyst"
          detail="Off by default. Tessiv works normally without it."
          switchValue={status.enabled}
          onSwitch={(v) => void enable(v)}
        />
        <SettingsRow title="Status" detail={status.availability.message} value={status.availability.available ? 'Available' : 'Unavailable'} />
      </Surface>
      {!status.capability.supported ? (
        <SecurityAlert title="This device can't run the model" detail={status.capability.reasons.join(' ')} />
      ) : null}
      {notice ? <SecurityAlert tone="neutral" title="Model" detail={notice} /> : null}
      {d.error && !d.active ? <SecurityAlert title="Download failed" detail={d.error} /> : null}

      {status.enabled && status.models?.length ? (
        <>
          <SectionHeader title="Choose a model" detail="Larger models write better explanations but need more memory." />
          <Surface>
            {status.models.map((model) => (
              <SettingsRow
                key={model.id}
                title={`${model.name}${model.selected ? ' · selected' : ''}`}
                detail={`${formatBytes(model.bytes)} · ${model.license} · ${model.gated ? 'needs a Hugging Face token' : 'no sign-in needed'}${model.recommended ? ' · recommended for this phone' : ''}${model.installed ? ' · installed' : ''}${model.supported ? '' : ` · ${model.reasons.join(' ')}`}`}
                value={model.selected ? 'Selected' : model.supported ? 'Use' : 'Not supported'}
                onPress={model.selected || !model.supported || d.active ? undefined : () => void setting('aiModelId', model.id).then(refresh)}
              />
            ))}
          </Surface>
        </>
      ) : null}
      <SectionHeader title="Model" />
      <Surface>
        <SettingsRow title="Name" value={m.name} />
        <SettingsRow title="Version" detail={m.version} />
        <SettingsRow title="License" detail={`${m.license}. Downloaded from ${m.repository}.`} />
        <SettingsRow title="Installed" value={m.installed ? `Yes${m.source ? ` (${m.source})` : ''}` : 'No'} />
        <SettingsRow title="Storage used" value={formatBytes(status.storageBytes)} detail="Kept only in Tessiv's private app storage." />
        {m.sha256 ? <SettingsRow title="SHA-256" detail={m.sha256} /> : null}
        <SettingsRow
          title="Inference"
          value={engine === 'ready' ? 'Loaded' : engine === 'generating' ? 'Running' : engine === 'loading' ? 'Loading…' : engine === 'error' ? 'Error' : 'Not loaded'}
          detail={`${status.engine.backend ? `Running on the ${status.engine.backend === 'gpu' ? 'graphics chip (GPU)' : 'processor (CPU)'}. ` : ''}${status.engine.gpu === 'failed' ? 'The graphics chip did not work with this model, so the processor is used. ' : ''}${status.engine.loadMillis ? `Last load took ${(status.engine.loadMillis / 1000).toFixed(1)} s. ` : ''}Device RAM: ${formatBytes(status.engine.deviceRamAvailable)} free of ${formatBytes(status.engine.deviceRamTotal)}. While loaded, the model uses about as much memory as its size (${formatBytes(Math.max(m.expectedBytes, 1e9))}).${status.engine.error ? ` ${status.engine.error}` : ''}`}
        />
      </Surface>

      {d.active ? (
        <Surface style={{ padding: 18, gap: 10 }}>
          <Label weight="500">
            Downloading {formatBytes(d.downloaded)} of {formatBytes(d.total)}
          </Label>
          <View style={{ height: 6, backgroundColor: colors.divider, borderRadius: 3, overflow: 'hidden' }}>
            <View style={{ height: 6, width: `${d.total ? Math.min(100, (d.downloaded / d.total) * 100) : 0}%`, backgroundColor: colors.accent }} />
          </View>
          <Button secondary title="Cancel download" onPress={() => void act(() => NativeSecurity.aiCancelDownload()).then(refresh)} />
        </Surface>
      ) : null}

      {status.enabled && status.capability.supported ? (
        <View style={{ gap: 10 }}>
          {!m.installed && !d.active ? (
            <>
              <Button
                title={`${d.downloaded > 0 ? 'Resume download' : 'Download model'} (${formatBytes(m.expectedBytes)})`}
                onPress={() => (status.gated ? setTokenSheet(true) : void download())}
              />
              <Button secondary title="Import a model file" onPress={() => void importFile()} />
            </>
          ) : null}
          {m.installed ? (
            <>
              {engine === 'ready' || engine === 'generating' ? (
                <Button secondary title="Unload from memory" onPress={() => void act(() => NativeSecurity.aiUnload()).then(refresh)} />
              ) : (
                <Button title={engine === 'loading' ? 'Loading…' : 'Initialize (load into memory)'} disabled={engine === 'loading'} onPress={() => void act(() => NativeSecurity.aiLoad()).then(refresh)} />
              )}
              <Button secondary title="Update model" disabled={d.active} onPress={() => (status.gated ? setTokenSheet(true) : void download())} />
              <Button secondary title="Delete model" onPress={() => setConfirmDelete(true)} />
            </>
          ) : null}
        </View>
      ) : null}

      {status.enabled ? (
        <>
          <SectionHeader title="Unload when idle" detail={`Frees about ${formatBytes(Math.max(m.expectedBytes, 1e9))} of memory after the analyst has not been used for this long.`} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['1', '5', '15', '30'].map((v) => (
              <Chip key={v} label={`${v} min`} selected={String(status.idleMinutes) === v} onPress={() => void setting('aiIdleMinutes', v).then(refresh)} />
            ))}
          </View>
        </>
      ) : null}

      <SectionHeader title="Privacy" />
      <Label muted size={13}>
        Questions, answers and security data never leave your phone. The only network use is the model download you start. The AI sees a small, sanitized summary of Tessiv's findings: app names, risk levels and signal codes. It never sees passwords, messages, photos, recordings, clipboard, packet contents or the websites you visit.
      </Label>

      <ConfirmationSheet
        visible={tokenSheet}
        title={`Download ${m.name}`}
        detail={'Google requires accepting the Gemma terms before downloading. 1) Sign in at huggingface.co and accept the terms on the model page. 2) Create a read access token in your Hugging Face settings. 3) Paste it here.\n\nThe token is used only for this download and is not saved.'}
        confirmTitle="Start download"
        onClose={() => {
          setToken('');
          setTokenSheet(false);
        }}
        onConfirm={() => void download()}
      >
        <TextInput
          value={token}
          onChangeText={setToken}
          placeholder="hf_…"
          placeholderTextColor={colors.secondary}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Hugging Face access token"
          style={{ minHeight: 48, borderWidth: 1, borderColor: colors.divider, borderRadius: 10, paddingHorizontal: 14, color: colors.text, backgroundColor: colors.surface }}
        />
        <Button secondary title="Open the model page" onPress={() => void Linking.openURL(m.repository)} />
      </ConfirmationSheet>
      <ConfirmationSheet
        visible={confirmDelete}
        title="Delete the model?"
        detail={`Removes ${formatBytes(status.storageBytes)} from Tessiv's storage. You can download it again later.`}
        confirmTitle="Delete model"
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void act(() => NativeSecurity.aiDelete()).then(refresh);
        }}
      />
    </Page>
  );
}
