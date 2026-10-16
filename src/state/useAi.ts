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
  engine: { state: string; loadMillis: number; error: string | null; deviceRamTotal: number; deviceRamAvailable: number; backend?: 'gpu' | 'cpu' | null; gpu?: string };
  download: { active: boolean; downloaded: number; total: number; error: string | null };
  idleMinutes: number;
  gated: boolean;
  models: {
    id: string;
    name: string;
    bytes: number;
    gated: boolean;
    license: string;
    supported: boolean;
    reasons: string[];
    installed: boolean;
    selected: boolean;
    recommended: boolean;
  }[];
};
export type AiTask = 'explain' | 'why' | 'actions' | 'ask' | 'summary' | 'prioritize' | 'scam';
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
  const [stopped, setStopped] = useState(false);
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
      else if (e.type === 'status') {
        if (e.text !== 'cancelled') setPhase(e.text === 'generating' ? 'generating' : 'loading');
      }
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
    setStopped(false);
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

  // The answer stops at once in the UI; the native run winds down in the background and its late output is ignored.
  const cancel = useCallback(() => {
    const id = current.current;
    if (!id) return;
    current.current = null;
    setStopped(true);
    setPhase('done');
    void NativeSecurity.aiCancel(id).catch(() => {});
  }, []);

  // Small models sometimes use Markdown despite instructions; show clean text.
  const clean = text.replace(/\*\*|__|^#{1,6}\s+/gm, '');
  return { text: clean, phase, error, context, run, cancel, stopped, busy: phase === 'loading' || phase === 'generating' };
}
