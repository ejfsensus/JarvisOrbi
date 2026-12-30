export type MacVoice = { id: string; name: string; language: string };
export type VoicePreferences = { voice: string; speed: number };

export function hasMacVoice() {
  return typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__ && !!window.navigator?.platform?.includes('Mac');
}

const storageKey = 'openjarvis-mac-voice';

export function loadVoice(): VoicePreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    return {
      voice: typeof saved.voice === 'string' ? saved.voice : '',
      speed: typeof saved.speed === 'number' && saved.speed >= 0.6 && saved.speed <= 1.5 ? saved.speed : 1,
    };
  } catch {
    return { voice: '', speed: 1 };
  }
}

export function saveVoice(prefs: VoicePreferences) {
  localStorage.setItem(storageKey, JSON.stringify(prefs));
}

export async function listVoices() {
  const { invoke } = await import('@tauri-apps/api/core');
  const voices = await invoke<MacVoice[]>('local_voices');
  return voices.sort((a, b) => a.language.localeCompare(b.language) || a.name.localeCompare(b.name));
}

export async function runAudio<T>(
  command: 'listen_orbi' | 'speak_local',
  args: Record<string, unknown>,
  signal: AbortSignal,
  onProgress: (event: string) => void,
  onFinishReady?: (finish: () => void) => void,
) {
  const { invoke, Channel } = await import('@tauri-apps/api/core');
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  const token = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  const stop = (discard: boolean) => void invoke('stop_orbi_audio', { token, discard }).catch(() => {});
  const cancel = () => stop(true);
  const progress = new Channel<string>();
  let active = true;
  progress.onmessage = (event) => {
    if (active && !signal.aborted) onProgress(event);
  };
  onFinishReady?.(() => stop(false));
  signal.addEventListener('abort', cancel, { once: true });
  try {
    return await invoke<T>(command, { ...args, token, progress });
  } finally {
    active = false;
    signal.removeEventListener('abort', cancel);
  }
}
