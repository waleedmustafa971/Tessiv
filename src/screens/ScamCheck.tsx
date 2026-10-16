import React, { useCallback, useEffect, useState } from 'react';
import { Keyboard, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import NativeSecurity from '../../specs/NativeSecurity';
import type { ImageReading, Routes, ScamReport, ScamSignal } from '../models';
import { Button, Label, Page, SectionHeader, SecurityAlert, Surface } from '../components/ui';
import { AiAnswer } from '../components/ai';
import { useSecurity } from '../state/SecurityProvider';
import { useAiAnswer, useAiStatus } from '../state/useAi';

/** Addresses are shown left-to-right and isolated, so surrounding Arabic or crafted text cannot reorder them. */
const ltr = (s: string) => `⁦${s}⁩`;

function SignalRow({ signal }: { signal: ScamSignal }) {
  const { colors } = useSecurity();
  const color = signal.level === 'warning' ? colors.danger : signal.level === 'caution' ? colors.warning : colors.secondary;
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 7, backgroundColor: color }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Label weight="500" size={14}>
          {signal.title}
        </Label>
        <Label muted size={13}>
          {signal.detail}
        </Label>
      </View>
    </View>
  );
}

export default function ScamCheck({ route }: NativeStackScreenProps<Routes, 'ScamCheck'>) {
  const { act, colors } = useSecurity();
  const { status } = useAiStatus();
  const answer = useAiAnswer();
  const [input, setInput] = useState(route.params?.text ?? '');
  const [checked, setChecked] = useState('');
  const [report, setReport] = useState<ScamReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [image, setImage] = useState<ImageReading | null>(null);

  const check = useCallback(
    async (text: string) => {
      if (!text.trim()) return;
      Keyboard.dismiss();
      setBusy(true);
      const result = await act(() => NativeSecurity.checkMessage(text));
      if (result) {
        setReport(JSON.parse(result));
        setChecked(text);
        answer.cancel();
      }
      setBusy(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [act],
  );

  // Text read from an image goes into the box so the user can fix reading mistakes before checking it.
  const readImage = useCallback(
    async (shared: boolean) => {
      setReading(true);
      setReport(null);
      answer.cancel();
      const raw = await act(() => (shared ? NativeSecurity.reviewSharedImage() : NativeSecurity.reviewImage()));
      setReading(false);
      if (!raw) return;
      const result: ImageReading = JSON.parse(raw);
      if (result.result === 'cancelled') return;
      setImage(result);
      if (result.result === 'read') {
        const parts = [...result.codes.map((c) => c.text), result.text].filter((p) => p.trim());
        setInput(parts.join('\n\n').slice(0, 10000));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [act],
  );
  useEffect(() => {
    if (route.params?.image) void readImage(true);
  }, [route.params?.image, route.params?.nonce, readImage]);

  // Shared or selected text is checked as soon as it arrives; a new share replaces the previous one.
  useEffect(() => {
    const text = route.params?.text;
    if (!text) return;
    setInput(text);
    void check(text);
  }, [route.params?.text, route.params?.nonce, check]);

  const tone = report?.level === 'warning' ? colors.danger : report?.level === 'caution' ? colors.warning : colors.secondary;
  const aiReady = status?.availability.available === true;

  return (
    <Page>
      <Label size={30} weight="500">
        Check a message
      </Label>
      <Label muted>
        Paste a message or link, or share one to Tessiv from any app. Tessiv checks it on this phone. It never opens
        links and never sends or saves the message.
      </Label>
      {route.params?.source && route.params.text && route.params.text === input ? (
        <Label muted size={12}>
          {route.params.source === 'selection' ? 'From selected text' : 'Shared from another app'}
          {route.params.truncated ? ' · only the first 10,000 characters were kept' : ''}
        </Label>
      ) : null}
      <TextInput
        value={input}
        onChangeText={setInput}
        multiline
        maxLength={10000}
        placeholder="Paste the message or link here"
        placeholderTextColor={colors.secondary}
        autoCorrect={false}
        accessibilityLabel="Message to check"
        textAlignVertical="top"
        style={{
          minHeight: 140,
          maxHeight: 280,
          borderWidth: 1,
          borderColor: colors.divider,
          borderRadius: 10,
          padding: 14,
          color: colors.text,
          backgroundColor: colors.surface,
          fontSize: 15,
        }}
      />
      <View style={{ gap: 10 }}>
        <Button title={busy ? 'Checking…' : 'Check'} disabled={busy || reading || !input.trim()} onPress={() => void check(input)} />
        <Button
          secondary
          title={reading ? 'Reading the image…' : 'Check a screenshot or QR code'}
          disabled={reading}
          onPress={() => void readImage(false)}
        />
        {input || report ? (
          <Button
            secondary
            title="Clear"
            onPress={() => {
              setInput('');
              setReport(null);
              setImage(null);
              setChecked('');
              answer.cancel();
            }}
          />
        ) : null}
      </View>

      {image?.result === 'refused' ? <SecurityAlert title="Image not read" detail={image.message} /> : null}
      {image?.result === 'read' && !report ? (
        <Surface style={{ padding: 18, gap: 8 }}>
          <Label muted size={12}>
            READ FROM THE IMAGE
          </Label>
          <Label size={14}>
            {image.codes.length
              ? `${image.codes.length} QR code${image.codes.length === 1 ? '' : 's'} found. `
              : 'No QR code found. '}
            {image.text.trim() ? 'Text was read from the image.' : image.ocrError ?? 'No text was found.'}
          </Label>
          {image.codes.map((c, i) => (
            <Label key={i} muted size={13}>
              QR code: {ltr(c.text.slice(0, 300))}
            </Label>
          ))}
          <Label muted size={12}>
            {image.codes.length || image.text.trim()
              ? `Reading can make mistakes. Correct the text in the box above if needed, then tap Check.${image.codes.length ? ' The QR code was not opened.' : ''}`
              : 'Try a clearer screenshot, or type the message instead.'}
          </Label>
        </Surface>
      ) : null}

      {report ? (
        <>
          <Surface style={{ padding: 22, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone }} />
              <Label muted size={12}>
                SCAM CHECK
              </Label>
            </View>
            <Label size={26} weight="500" style={{ color: report.level === 'none' ? colors.text : tone }}>
              {report.title}
            </Label>
            <Label muted size={14}>
              {report.detail}
            </Label>
            {report.truncated ? (
              <Label muted size={12}>
                Only the first 10,000 of {report.length.toLocaleString()} characters were checked.
              </Label>
            ) : null}
            {checked !== input ? (
              <Label size={12} style={{ color: colors.warning }}>
                The text has changed since this check. Tap Check again.
              </Label>
            ) : null}
          </Surface>

          {report.signals.length ? (
            <View style={{ gap: 4 }}>
              <SectionHeader title="In the message" />
              {report.signals.map((s) => (
                <SignalRow key={s.id} signal={s} />
              ))}
            </View>
          ) : null}

          {report.links.length ? (
            <View style={{ gap: 12 }}>
              <SectionHeader
                title={report.links.length === 1 ? 'The link' : `${report.links.length} links`}
                detail="Where each address really goes, read from the text. Tessiv did not open them."
              />
              {report.links.map((l, i) => (
                <Surface key={`${l.text}-${i}`} style={{ padding: 16, gap: 6 }}>
                  <Label muted size={12}>
                    GOES TO
                  </Label>
                  <Label size={18} weight="500">
                    {ltr(l.registrable ?? (l.unicodeHost || l.scheme || 'Unreadable address'))}
                  </Label>
                  {l.unicodeHost && l.unicodeHost !== l.registrable ? (
                    <Label muted size={12}>
                      Full address: {ltr(l.unicodeHost)}
                    </Label>
                  ) : null}
                  {l.idn ? (
                    <Label muted size={12}>
                      Encoded form: {ltr(l.host)}
                    </Label>
                  ) : null}
                  {l.signals.length ? (
                    l.signals.map((s) => <SignalRow key={s.id} signal={s} />)
                  ) : (
                    <Label muted size={13}>
                      No signs found for this address. That does not mean the site is safe.
                    </Label>
                  )}
                </Surface>
              ))}
            </View>
          ) : null}

          {aiReady ? (
            <View style={{ gap: 12 }}>
              {answer.phase === 'idle' ? (
                <Button
                  secondary
                  title="Explain with Tessiv AI"
                  onPress={() => void answer.run('scam', { question: checked })}
                />
              ) : null}
              <AiAnswer answer={answer} title="Tessiv AI" />
            </View>
          ) : null}

          <Label muted size={12}>
            Tessiv checks for signs it knows, using rules on this phone. It can't see who really sent the message, and
            a result without warning signs is not proof the message is genuine. Nothing you check is stored.
          </Label>
        </>
      ) : null}
    </Page>
  );
}
