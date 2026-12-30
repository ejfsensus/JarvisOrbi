import { useEffect, useState } from 'react';
import { listVoices, loadVoice, saveVoice, type MacVoice, type VoicePreferences } from '../../lib/orbi/nativeVoice';
import { useActivity } from '../../lib/orbi/activity';
import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';

const preview = 'orbi-voice-preview';

export function VoiceSettings() {
  const [voices, setVoices] = useState<MacVoice[]>([]);
  const [prefs, setPrefs] = useState(loadVoice);
  const [error, setError] = useState('');
  const tts = useTtsStore();
  const model = useAppStore((s) => s.selectedModel);
  const busy = useActivity((s) => s.voiceActive || s.speech !== 'idle');
  const playing = tts.speakingId === preview;

  useEffect(() => {
    listVoices().then(setVoices).catch(() => setError('Could not load installed voices.'));
    return () => {
      const playback = useTtsStore.getState();
      if (playback.speakingId === preview) playback.stop();
    };
  }, []);

  function change(next: VoicePreferences) {
    if (playing) tts.stop();
    saveVoice(next);
    setPrefs(next);
  }

  return (
    <fieldset className="flex flex-col gap-3 py-3 text-sm">
      <legend className="font-medium">Local Mac voice</legend>
      <p className="text-xs text-[var(--color-text-secondary)]">
        Spoken replies and read-aloud use installed voices. Orbi uses {model || 'the selected chat model'}.
        Change models in the main app with ⌘K.
      </p>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Mac voice" value={prefs.voice}
          className="min-w-0 flex-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg-secondary)] p-2"
          onChange={(e) => change({ ...prefs, voice: e.target.value })}>
          <option value="">System default</option>
          {voices.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.language}</option>)}
        </select>
        <button className="rounded-lg bg-[var(--color-accent)] px-3 py-2 text-white disabled:opacity-50"
          disabled={busy} onClick={() => playing ? tts.stop() :
            void tts.speak(preview, 'Hello, I’m Orbi. How can I help you today?')}>
          {playing ? 'Stop preview' : 'Preview voice'}
        </button>
      </div>
      <label className="flex items-center gap-3">
        Speed
        <input type="range" min="0.6" max="1.5" step="0.1" value={prefs.speed}
          className="flex-1" onChange={(e) => change({ ...prefs, speed: e.target.valueAsNumber })} />
        {prefs.speed.toFixed(1)}×
      </label>
      {error && <p role="alert">{error}</p>}
      {tts.errorId === preview && <p role="alert">{tts.error}</p>}
    </fieldset>
  );
}
