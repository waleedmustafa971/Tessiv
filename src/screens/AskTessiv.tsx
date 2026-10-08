import React, { useEffect, useRef, useState } from 'react';
import { Keyboard, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Routes } from '../models';
import { Button, Chip, EmptyState, Label, Page, Surface } from '../components/ui';
import { AiAnswer } from '../components/ai';
import { useSecurity } from '../state/SecurityProvider';
import { useAiAnswer, useAiStatus, type AiTask } from '../state/useAi';
import NativeSecurity from '../../specs/NativeSecurity';
import { useKeyboardHeight } from '../state/useKeyboardHeight';

const SUGGESTIONS: { label: string; task: AiTask; days?: number }[] = [
  { label: 'Which apps should I review first?', task: 'prioritize' },
  { label: 'Anything unusual happened today?', task: 'summary', days: 1 },
  { label: 'Summarize this week', task: 'summary', days: 7 },
  { label: 'What was uploading data today?', task: 'ask' },
  { label: 'Which apps can drain my battery?', task: 'ask' },
  { label: 'Why does an app need accessibility?', task: 'ask' },
];

type Turn = { question: string; answer: string };

export default function AskTessiv({ route }: NativeStackScreenProps<Routes, 'AskTessiv'>) {
  const { colors } = useSecurity();
  const nav = useNavigation<NativeStackNavigationProp<Routes>>();
  const { status } = useAiStatus();
  const answer = useAiAnswer();
  const [input, setInput] = useState('');
  const [asked, setAsked] = useState<string | null>(null);
  // Kept only in this screen's memory; conversations are never stored or sent anywhere.
  const [history, setHistory] = useState<Turn[]>([]);
  const started = useRef(false);
  const scroll = useRef<ScrollView>(null);
  const keyboard = useKeyboardHeight();
  const insets = useSafeAreaInsets();
  const appName = route.params?.appName;
  const packageName = route.params?.packageName;

  const ask = (label: string, task: AiTask, options: { question?: string; days?: number } = {}) => {
    if (answer.text && asked) setHistory((h) => [...h.slice(-4), { question: asked, answer: answer.text.trim() }]);
    setAsked(label);
    // Close the keyboard so the answer has room to show.
    Keyboard.dismiss();
    void answer.run(task, { packageName, ...options });
  };

  const suggestions: { label: string; run: () => void }[] = appName
    ? [
        ['Why is this app risky?', 'why'],
        ['Explain the findings', 'explain'],
        ['What should I do?', 'actions'],
      ].map(([label, task]) => ({ label, run: () => ask(label, task as AiTask) }))
    : SUGGESTIONS.map((s) => ({ label: s.label, run: () => ask(s.label, s.task, { days: s.days, question: s.label }) }));
  const chips = suggestions.map((s) => <Chip key={s.label} label={s.label} selected={false} onPress={() => !answer.busy && s.run()} />);

  // Loading the model takes several seconds; start it while the user reads the screen or types.
  const warmed = useRef(false);
  useEffect(() => {
    if (warmed.current || !status?.availability.available || status.engine.state !== 'unloaded') return;
    warmed.current = true;
    void NativeSecurity.aiLoad().catch(() => undefined);
  }, [status?.availability.available, status?.engine.state]);

  useEffect(() => {
    if (started.current || !status?.availability.available) return;
    const p = route.params;
    if (p?.task) {
      started.current = true;
      ask(p.task === 'summary' ? (p.days && p.days > 1 ? 'Summarize this week' : "Summarize today's activity") : p.task === 'prioritize' ? 'Which apps should I review first?' : p.question ?? 'Question', p.task, { days: p.days, question: p.question });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.availability.available]);

  if (status && !status.availability.available)
    return (
      <Page>
        <Label size={30} weight="500">
          Ask Tessiv
        </Label>
        <EmptyState
          title={status.enabled ? 'The AI analyst is not ready' : 'AI Security Analyst is off'}
          detail={`${status.availability.message} Everything else in Tessiv keeps working without it.`}
          action={<Button title="Set up AI Security Analyst" onPress={() => nav.navigate('AiAnalyst')} />}
        />
      </Page>
    );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* The conversation scrolls; the question bar stays above the keyboard, like a chat app. */}
      <ScrollView
        ref={scroll}
        contentContainerStyle={{ padding: 24, paddingBottom: 16, gap: 24 }}
        keyboardShouldPersistTaps="handled"
        // Keep the newest question and the streaming answer in view.
        onContentSizeChange={() => asked && scroll.current?.scrollToEnd({ animated: true })}
      >
        <View style={{ gap: 4 }}>
          <Label size={30} weight="500">
            Ask Tessiv
          </Label>
          <Label muted size={13}>
            {appName ? `Questions about ${appName}. ` : ''}Answers come only from Tessiv's findings on this phone and its built-in security notes.
          </Label>
        </View>
        {history.map((turn, i) => (
          <Surface key={i} style={{ padding: 16, gap: 8 }}>
            <Label weight="500" size={14}>
              {turn.question}
            </Label>
            <Label size={14}>{turn.answer}</Label>
          </Surface>
        ))}
        {asked ? (
          <Label weight="500" size={14}>
            {asked}
          </Label>
        ) : null}
        <AiAnswer answer={answer} />
        {/* Before the first question the suggestions fill the screen; afterwards they move above the question bar so the newest answer stays last. */}
        {!asked ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{chips}</View> : null}
      </ScrollView>
      <View
        style={{
          gap: 10,
          paddingTop: 10,
          // React Native reports the keyboard height without the navigation bar beneath it, so both are added.
          paddingBottom: keyboard + insets.bottom + 10,
          borderTopWidth: 1,
          borderTopColor: colors.divider,
          backgroundColor: colors.background,
        }}
      >
        {asked ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 24 }}>
            {chips}
          </ScrollView>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 24 }}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={appName ? `Ask about ${appName}` : 'Ask about your device'}
            placeholderTextColor={colors.secondary}
            accessibilityLabel="Question for Tessiv"
            maxLength={500}
            style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.divider, borderRadius: 10, paddingHorizontal: 14, color: colors.text, backgroundColor: colors.surface }}
          />
          <View style={{ width: 84 }}>
            <Button
              title="Ask"
              disabled={!input.trim() || answer.busy}
              onPress={() => {
                const q = input.trim();
                setInput('');
                ask(q, 'ask', { question: q });
              }}
            />
          </View>
        </View>
      </View>
    </View>
  );
}
