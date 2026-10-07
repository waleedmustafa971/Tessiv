import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Button, Label, Surface } from './ui';
import { useSecurity } from '../state/SecurityProvider';
import type { useAiAnswer } from '../state/useAi';

type Answer = ReturnType<typeof useAiAnswer>;

/** Streams an AI answer and always shows that it explains Tessiv's findings rather than issuing a verdict. */
export function AiAnswer({ answer, title = 'Tessiv AI' }: { answer: Answer; title?: string }) {
  const { colors } = useSecurity();
  const [showFacts, setShowFacts] = useState(false);
  if (answer.phase === 'idle') return null;
  return (
    <Surface style={{ padding: 18, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Label muted size={12}>
          {title.toUpperCase()} · ON-DEVICE
        </Label>
        <Label muted size={12}>
          {answer.phase === 'loading' ? 'Loading model…' : answer.phase === 'generating' ? 'Writing…' : ''}
        </Label>
      </View>
      {answer.text ? <Label size={14}>{answer.text.trim()}</Label> : null}
      {answer.phase === 'loading' && !answer.text ? (
        <Label muted size={13}>
          The first answer after the model loads can take a little while.
        </Label>
      ) : null}
      {answer.error ? <Label size={13} style={{ color: colors.warning }}>{answer.error}</Label> : null}
      {answer.stopped ? <Label muted size={12}>Stopped.</Label> : null}
      {answer.busy ? <Button secondary title="Stop" onPress={answer.cancel} /> : null}
      <Label muted size={11}>
        Generated on this phone from Tessiv's own findings. Tessiv's rules decide risk; this text only explains them and can be wrong.
      </Label>
      {answer.context ? (
        <Pressable accessibilityRole="button" onPress={() => setShowFacts((v) => !v)} hitSlop={8}>
          <Label size={12} weight="500" style={{ color: colors.accent }}>
            {showFacts ? 'Hide what Tessiv shared with the AI' : 'What Tessiv shared with the AI'}
          </Label>
        </Pressable>
      ) : null}
      {showFacts && answer.context ? (
        <Label muted size={11}>
          {JSON.stringify(answer.context, null, 1)}
        </Label>
      ) : null}
    </Surface>
  );
}
