import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { create } from 'zustand';
import { toast } from 'sonner';
import { isTauri } from '../../lib/api';
import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';
import { useActivity, phaseFor, type Phase } from '../../lib/orbi/activity';
import { useResting } from '../../lib/orbi/useResting';
import { cancelVoice, toggleVoice } from '../../lib/orbi/voiceTurn';

export const useDesktopOrbi = create(() => ({ available: false, quick: false }));

async function configure(reset = false) {
  const { invoke } = await import('@tauri-apps/api/core');
  const s = useAppStore.getState().settings;
  await invoke('configure_orbi', { reset, options: {
    enabled: s.orbiPanel, hidden: s.orbiHidden, spaces: s.orbiSpaces,
    paused: s.orbiPaused, size: s.orbiSize,
  } });
}

export function PanelSettings() {
  const available = useDesktopOrbi((s) => s.available);
  const settings = useAppStore((s) => s.settings);
  const update = useAppStore((s) => s.updateSettings);
  if (!available) return null;
  return (
    <fieldset className="flex flex-col gap-3 text-sm">
      <label className="flex items-center justify-between">
        Floating Orbi on Mac
        <input type="checkbox" role="switch" checked={settings.orbiPanel}
          onChange={(e) => update({ orbiPanel: e.target.checked, orbiHidden: false })} />
      </label>
      {settings.orbiPanel && <>
        <p className="text-xs text-[var(--color-text-secondary)]">
          Click the orb to speak. Pause or click again to send. Click during a reply to stop.
          Choose your voice in Speech. Type in the main window.
        </p>
        <label className="flex items-center justify-between">
          Diameter · {settings.orbiSize} pt
          <input type="range" min={64} max={160} value={settings.orbiSize}
            onChange={(e) => update({ orbiSize: e.target.valueAsNumber })} />
        </label>
        <label className="flex items-center justify-between">
          Show on all Spaces
          <input type="checkbox" role="switch" checked={settings.orbiSpaces}
            onChange={(e) => update({ orbiSpaces: e.target.checked })} />
        </label>
        <div className="flex gap-4">
          <button className="underline" onClick={() => update({ orbiHidden: !settings.orbiHidden })}>
            {settings.orbiHidden ? 'Show orb' : 'Hide orb'}
          </button>
          <button className="underline" onClick={() => configure(true).catch(() => toast.error('Cannot reset Orbi'))}>
            Reset position
          </button>
        </div>
      </>}
    </fieldset>
  );
}

// A document is a producer. Counters survive component remounts, never reloads.
let seq = 0;
let turn = 0;
let instance = 0;
let lastOwner: string | undefined;
let lastPhase: Phase | undefined;
const live = new Set<Phase>(['Waiting','Thinking','Writing','Working','Searching','Listening','Transcribing','Speaking']);

function Publisher() {
  const activity = useActivity();
  const hasModel = useAppStore((s) => !!s.selectedModel);
  const speaking = useTtsStore((s) => s.state === 'speaking');
  const owner = activity.turn?.id;
  const current = phaseFor(activity, activity.turn?.chat ?? null, hasModel, speaking, false);
  const resting = useResting(current === 'Idle');
  const phase = current === 'Idle' && resting ? 'Resting' : current;
  useEffect(() => {
    instance ||= crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    if (!lastPhase || lastOwner !== owner || !live.has(lastPhase)) turn++;
    lastOwner = owner;
    lastPhase = phase;
    let disposed = false;
    const send = async () => {
      const { invoke } = await import('@tauri-apps/api/core');
      if (disposed) return;
      const snapshot = { version: 1, instance, seq: ++seq, turn, phase };
      await invoke('orbi_status', { snapshot }).catch(() => {});
    };
    void send();
    const timer = live.has(phase) ? setInterval(send, 5000) : undefined;
    window.addEventListener('pageshow', send);
    window.addEventListener('focus', send);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('pageshow', send);
      window.removeEventListener('focus', send);
    };
  }, [phase, owner]);
  if (!activity.voiceActive) return null;
  return (
    <div className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-sm shadow-lg">
      <span role="status">{current === 'Idle' ? 'Starting voice…' : current}</span>
      {current === 'Listening' && (
        <button type="button" className="underline" onClick={() => void toggleVoice()}>Send</button>
      )}
      <button type="button" className="underline" onClick={cancelVoice}>
        {current === 'Speaking' ? 'Stop' : 'Cancel'}
      </button>
    </div>
  );
}

export function DesktopOrbi() {
  const navigate = useNavigate();
  const available = useDesktopOrbi((s) => s.available);
  const { orbiPanel, orbiHidden, orbiSpaces, orbiSize, orbiPaused } = useAppStore((s) => s.settings);
  useEffect(() => {
    if (!isTauri() || !navigator.platform.includes('Mac')) return;
    let disposed = false;
    const bind = async () => {
      const { invoke } = await import('@tauri-apps/api/core');
      if (!await invoke<boolean>('orbi_available') || disposed) return;
      const { listen } = await import('@tauri-apps/api/event');
      const offQuick = await listen<boolean>('orbi-quick', ({ payload }) => {
        useDesktopOrbi.setState({ quick: payload });
      });
      const offAction = await listen<string>('orbi-action', async ({ payload }) => {
        if (disposed) return;
        const { settings, updateSettings, importOverlayConversation } = useAppStore.getState();
        switch (payload) {
          case 'voice': void toggleVoice(); break;
          case 'cancel-voice': cancelVoice(); break;
          case 'pause': updateSettings({ orbiPaused: !settings.orbiPaused }); break;
          case 'hide': updateSettings({ orbiHidden: true }); break;
          case 'toggle': updateSettings({ orbiHidden: !settings.orbiHidden }); break;
          case 'settings': navigate('/settings'); break;
          case 'open': {
            navigate('/');
            if (useAppStore.getState().settings.orbiPanel) break;
            const before = useAppStore.getState().activeId;
            if (useDesktopOrbi.getState().quick || useAppStore.getState().streamState.isStreaming) break;
            const id = await importOverlayConversation();
            const app = useAppStore.getState();
            if (id && !disposed && app.activeId === before && !app.streamState.isStreaming &&
                !useDesktopOrbi.getState().quick && app.conversations.some((c) => c.id === id)) {
              app.selectConversation(id);
            }
          }
        }
      });
      if (!disposed) useDesktopOrbi.setState({ available: true });
      return () => { offQuick(); offAction(); };
    };
    const unbind = bind().catch(() => undefined);
    return () => {
      disposed = true;
      void unbind.then((off) => off?.());
    };
  }, [navigate]);

  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancelVoice();
    };
    window.addEventListener('keydown', cancel);
    return () => {
      window.removeEventListener('keydown', cancel);
      cancelVoice();
    };
  }, []);

  useEffect(() => {
    if (available) void configure().catch(() => {
      if (orbiPanel) {
        toast.error('Cannot start the floating orb. Check the Mac app resources.');
        useAppStore.getState().updateSettings({ orbiPanel: false });
      }
    });
  }, [available, orbiPanel, orbiHidden, orbiSpaces, orbiSize, orbiPaused]);
  return available && orbiPanel ? <Publisher /> : null;
}
