import { useCallback, useEffect, useRef, useState } from 'react';
import { DeviceEventEmitter } from 'react-native';
import NativeSecurity from '../../specs/NativeSecurity';

export type AiStatus = {
  enabled: boolean;
  availability: { state: string; available: boolean; message: string };
  capability: { supported: boolean; reasons: string[] };
  model: {
    id: string;
    name: string;
    version: string;
    license: string;
    repository: string;
    installed: boolean;
    bytes: number;
    expectedBytes: number;
    sha256: string | null;
    installedAt: number | null;
    source: string | null;
  };
  storageBytes: number;
  engine: { state: string; loadMillis: number; error: string | null; deviceRamTotal: number; deviceRamAvailable: number };
  download: { active: boolean; downloaded: number; total: number; error: string | null };
  idleMinutes: number;
};
export type AiTask = 'explain' | 'why' | 'actions' | 'ask' | 'summary' | 'prioritize';
type AiEvent = { requestId: string; type: 'context' | 'status' | 'token' | 'error' | 'done'; text: string | null; data: unknown };

/** Polls the native AI status. Cheap: no model loading happens here. */
export function useAiStatus(pollMs = 0) {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const refresh = useCallback(async () => {
    try {
      const next: AiStatus = JSON.parse(await NativeSecurity.aiStatus());
      setStatus(next);
      return next;
    } catch {
      return null;
    }
  }, []);
  useEffect(() => {
    void refresh();
    if (!pollMs) return;
    const timer = setInterval(() => void refresh(), pollMs);
    return () => clearInterval(timer);
  }, [refresh, pollMs]);
  return { status, refresh };
}

let counter = 0;
/** One streamed answer. Facts are assembled natively from Tessiv's database; JS sends only the task and identifiers. */
export function useAiAnswer() {
  const [text, setText] = useState('');
  const [phase, setPhase] = useState<'idle' | 'loading' | 'generating' | 'done' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [context, setContext] = useState<unknown>(null);
  const current = useRef<string | null>(null);

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('TessivAi', (event: { payload: string }) => {
      let e: AiEvent;
      try {
        e = JSON.parse(event.payload);
      } catch {
        return;
      }
      if (e.requestId !== current.current) return;
      if (e.type === 'context') setContext(e.data);
      else if (e.type === 'status') setPhase(e.text === 'generating' ? 'generating' : 'loading');
      else if (e.type === 'token') {
        setPhase('generating');
        setText((t) => t + (e.text ?? ''));
      } else if (e.type === 'error') {
        setError(e.text);
        setPhase('error');
      } else if (e.type === 'done') setPhase((p) => (p === 'error' ? p : 'done'));
    });
    return () => {
      sub.remove();
      if (current.current) void NativeSecurity.aiCancel(current.current).catch(() => {});
    };
  }, []);

  const run = useCallback(async (task: AiTask, options: { packageName?: string; question?: string; days?: number } = {}) => {
    if (current.current) await NativeSecurity.aiCancel(current.current).catch(() => {});
    const id = `ai-${Date.now()}-${++counter}`;
    current.current = id;
    setText('');
    setError(null);
    setContext(null);
    setPhase('loading');
    try {
      await NativeSecurity.aiGenerate(id, task, options.packageName ?? '', options.question ?? '', options.days ?? 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The AI analyst is unavailable.');
      setPhase('error');
    }
    return id;
  }, []);

  const cancel = useCallback(() => {
    if (current.current) void NativeSecurity.aiCancel(current.current).catch(() => {});
  }, []);

  return { text, phase, error, context, run, cancel, busy: phase === 'loading' || phase === 'generating' };
}
