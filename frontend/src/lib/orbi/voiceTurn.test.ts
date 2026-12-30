import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { phaseFor, useActivity } from './activity';
import { loadVoice, saveVoice } from './nativeVoice';
import { useTtsStore } from '../tts';
import { streamChat } from '../sse';
import { cancelVoice, toggleVoice } from './voiceTurn';
import { useAppStore } from '../store';

const { invoke } = vi.hoisted(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    clear: () => storage.clear(),
  });
  return { invoke: vi.fn() };
});
vi.mock('@tauri-apps/api/core', () => ({ invoke, Channel: class {} }));
vi.mock('../api', () => ({
  getBase: () => 'http://127.0.0.1:8000', getApiKey: () => 'local-auth',
}));
vi.mock('../sse', () => ({ streamChat: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), info: vi.fn() } }));

function phase() {
  return phaseFor(useActivity.getState(), useAppStore.getState().activeId, true,
    useTtsStore.getState().state === 'speaking', false);
}

beforeEach(() => {
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {}, navigator: { platform: 'MacIntel' } });
  localStorage.clear();
  useAppStore.setState({ activeId: null, messages: [], conversations: [], selectedModel: 'vendor/chat' });
  useAppStore.getState().updateSettings({ orbiPanel: true, orbiHidden: false });
  useActivity.setState({ voice: undefined, voiceActive: false, turn: null, reachable: true });
  invoke.mockReset();
  vi.mocked(streamChat).mockReset();
});

afterEach(() => {
  cancelVoice();
  useTtsStore.getState().stop();
  vi.useRealTimers();
});

it('listens, sends the transcript with the selected model, and speaks one finished reply locally', async () => {
  saveVoice({ voice: 'mac.voice', speed: 1.2 });
  const phases: string[] = [];
  invoke.mockImplementation(async (command, args) => {
    if (command === 'listen_orbi') {
      for (const event of ['waiting', 'listening', 'transcribing']) {
        args.progress.onmessage(event);
        phases.push(phase());
      }
      return { text: '  Hello  ' };
    }
    if (command === 'speak_local') {
      args.progress.onmessage('speaking');
      phases.push(phase());
    }
  });
  vi.mocked(streamChat).mockImplementation(async function* () {
    phases.push(phase());
    yield { data: JSON.stringify({ choices: [{ delta: { content: 'Hello there' } }] }) };
    phases.push(phase());
    yield { data: JSON.stringify({ choices: [{ finish_reason: 'stop' }] }) };
  });
  await toggleVoice();
  expect(phases).toEqual(['Waiting', 'Listening', 'Transcribing', 'Thinking', 'Writing', 'Speaking']);
  expect(phase()).toBe('Idle');
  expect(streamChat).toHaveBeenCalledWith(expect.objectContaining({
    model: 'vendor/chat', messages: [{ role: 'user', content: 'Hello' }],
  }), expect.any(AbortSignal));
  expect(invoke).toHaveBeenCalledWith('speak_local', expect.objectContaining({
    voice: 'mac.voice', speed: 1.2, text: 'Hello there',
  }));
  expect(useAppStore.getState().messages.map(m => m.content)).toEqual(['Hello', 'Hello there']);
  expect(invoke).toHaveBeenCalledTimes(2);
});

it('a second click ends recording, changing model discards an outstanding transcript', async () => {
  let complete!: (value: { text: string }) => void;
  invoke.mockImplementation(async (command, args) => {
    if (command === 'listen_orbi') {
      args.progress.onmessage('listening');
      return new Promise((resolve) => { complete = resolve; });
    }
  });
  const turn = toggleVoice();
  await vi.waitFor(() => expect(phase()).toBe('Listening'));
  await toggleVoice();
  expect(invoke).toHaveBeenCalledWith('stop_orbi_audio', expect.objectContaining({ discard: false }));
  useAppStore.getState().setSelectedModel('another');
  expect(invoke).toHaveBeenCalledWith('stop_orbi_audio', expect.objectContaining({ discard: true }));
  complete({ text: 'discard' });
  await turn;
  expect(streamChat).not.toHaveBeenCalled();
  expect(useAppStore.getState().messages).toEqual([]);
  expect(phase()).toBe('Idle');
});

it('never speaks server errors or partial output', async () => {
  vi.useFakeTimers();
  invoke.mockResolvedValue({ text: 'Hi' });
  vi.mocked(streamChat).mockImplementation(async function* () {
    yield { data: JSON.stringify({ choices: [{ delta: { content: 'partial' } }] }) };
    yield { data: JSON.stringify({ choices: [{ finish_reason: 'error' }] }) };
  });
  await toggleVoice();
  expect(phase()).toBe('Failed');
  expect(useActivity.getState().voiceActive).toBe(false);
  expect(invoke.mock.calls.some(([name]) => name === 'speak_local')).toBe(false);
  vi.advanceTimersByTime(10000);
  expect(phase()).toBe('Idle');
});

it('ignores invalid speed settings and never records while hidden', async () => {
  saveVoice({ voice: 'mac.voice', speed: 20 });
  expect(loadVoice()).toEqual({ voice: 'mac.voice', speed: 1 });
  useAppStore.getState().updateSettings({ orbiHidden: true });
  await toggleVoice();
  expect(invoke).not.toHaveBeenCalled();
});
