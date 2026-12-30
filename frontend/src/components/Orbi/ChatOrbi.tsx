import { useResting } from '../../lib/orbi/useResting';
import { useDesktopOrbi } from './DesktopOrbi';
import { useEffect, useState } from 'react';
import { CircleAlert, Mic, Settings, WifiOff } from 'lucide-react';
import { useNavigate } from 'react-router';
import { phaseFor, settleSuccess, useActivity, type Phase } from '../../lib/orbi/activity';
import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';
import { Orbit } from './Orbit';
import { Player } from './Player';
import { toggleVoice } from '../../lib/orbi/voiceTurn';

function useVisualPhase(phase: Phase, id?: string) {
  const [visual, setVisual] = useState({ phase, id });
  const defer = ['Thinking', 'Writing', 'Searching', 'Working'].includes(phase)
    && visual.id === id && !['Listening', 'Success', 'Offline', 'Failed'].includes(visual.phase);
  useEffect(() => {
    if (!defer) {
      setVisual({ phase, id });
      return;
    }
    const timer = setTimeout(() => setVisual({ phase, id }), 120);
    return () => clearTimeout(timer);
  }, [phase, id, defer]);
  return defer ? visual.phase : phase;
}

export function ChatOrbi({ empty }: { empty: boolean }) {
  const navigate = useNavigate();
  const activity = useActivity();
  const quick = useDesktopOrbi((s) => s.quick);
  const chat = useAppStore((s) => s.activeId);
  const paused = useAppStore((s) => s.settings.orbiPaused);
  const panel = useAppStore((s) => s.settings.orbiPanel && !s.settings.orbiHidden);
  const available = useDesktopOrbi((s) => s.available);
  const voice = panel && available;
  const action = voice ? 'Toggle Orbi voice' : 'Focus message input';
  const model = useAppStore((s) => s.selectedModel);
  const speakingId = useTtsStore((s) => s.state === 'speaking' ? s.speakingId : null);
  const speaking = useAppStore((s) => !!speakingId && s.messages.some((m) => m.id === speakingId));
  const current = phaseFor(activity, chat, !!model, speaking, false);
  const resting = useResting(current === 'Idle');
  const phase = current === 'Idle' && resting ? 'Resting' : current;
  const visual = useVisualPhase(phase, activity.turn?.chat === chat ? activity.turn.id : undefined);
  const ownsTurn = activity.turn?.chat === chat && !activity.turn.terminal;
  const count = phase === 'Searching' ? activity.turn?.searches : phase === 'Working' ? activity.turn?.tools : 0;
  const elapsed = useAppStore((s) => ownsTurn ? Math.floor(s.streamState.elapsedMs / 1000) : 0);
  const [announcement, setAnnouncement] = useState('');
  const problem = phase === 'Offline' || phase === 'Failed' || phase === 'Setup';
  const Icon = phase === 'Offline' ? WifiOff : phase === 'Failed' ? CircleAlert :
    phase === 'Setup' ? Settings : phase === 'Listening' ? Mic : null;

  useEffect(() => {
    if (phase !== 'Success') settleSuccess();
    const timeout = setTimeout(() => setAnnouncement(phase), 220);
    return () => clearTimeout(timeout);
  }, [phase, chat]);
  useEffect(() => {
    document.addEventListener('visibilitychange', settleSuccess);
    return () => document.removeEventListener('visibilitychange', settleSuccess);
  }, []);

  return (
    <div data-phase={phase} data-hero={empty} className={empty ? 'mt-auto mb-3 pt-5 flex flex-col items-center shrink-0 gap-3' :
      'flex items-center gap-3 px-5 py-2 pr-14'}>
      <button type="button" aria-label={action} title={action}
        className="relative rounded-full shrink-0 cursor-pointer motion-safe:transition-[width,height] duration-300 focus-visible:outline-2 focus-visible:outline-offset-4"
        style={{
          width: empty ? 'clamp(176px, 25vh, 224px)' : 40,
          height: empty ? 'clamp(176px, 25vh, 224px)' : 40,
          boxShadow: empty ? '0 10px 48px #5366f52b, 0 1px 8px #417dff30' : '0 2px 10px #5366f52b',
        }}
        onClick={() => voice ? void toggleVoice() : document.getElementById('chat-composer')?.focus()}>
        {empty && <Orbit />}
        <Player phase={visual} paused={paused} />
      </button>
      <div className="orbi-status flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>
        {Icon && <Icon size={14} aria-hidden="true" />}
        {!Icon && <i aria-hidden="true" />}
        <span key={phase} className="orbi-phase">{phase}</span>
        {count && count > 1 ? <span>{count} active</span> : null}
        {ownsTurn && elapsed > 0 && <span className="tabular-nums">{elapsed}s</span>}
        {quick && <span className="rounded-full bg-[var(--color-accent-subtle)] px-2 py-1">Quick chat active</span>}
        {problem && <button type="button" className="underline cursor-pointer"
          onClick={() => navigate('/settings')}>Settings</button>}
      </div>
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}
