import { useEffect, useState } from 'react';
import { CircleAlert, Mic, Settings, WifiOff } from 'lucide-react';
import { useNavigate } from 'react-router';
import { phaseFor, settleSuccess, useActivity, type Phase } from '../../lib/orbi/activity';
import { useAppStore } from '../../lib/store';
import { useTtsStore } from '../../lib/tts';
import { Player } from './Player';

function useResting(idle: boolean) {
  const [resting, setResting] = useState(false);
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const engage = () => {
      clearTimeout(timeout);
      setResting(false);
      if (idle) timeout = setTimeout(() => setResting(true), 90000);
    };
    engage();
    const events = ['pointerdown', 'keydown', 'focus', 'wheel'];
    events.forEach((name) => window.addEventListener(name, engage, { passive: true }));
    return () => {
      clearTimeout(timeout);
      events.forEach((name) => window.removeEventListener(name, engage));
    };
  }, [idle]);
  return resting;
}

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
  const chat = useAppStore((s) => s.activeId);
  const paused = useAppStore((s) => s.settings.orbiPaused);
  const model = useAppStore((s) => s.selectedModel);
  const speakingId = useTtsStore((s) => s.state === 'speaking' ? s.speakingId : null);
  const speaking = useAppStore((s) => !!speakingId && s.messages.some((m) => m.id === speakingId));
  const current = phaseFor(activity, chat, !!model, speaking, false);
  const resting = useResting(current === 'Idle');
  const phase = current === 'Idle' && resting ? 'Resting' : current;
  const visual = useVisualPhase(phase, activity.turn?.chat === chat ? activity.turn.id : undefined);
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
    <div className={empty ? 'mt-auto mb-3 pt-5 flex flex-col items-center shrink-0 gap-3' :
      'flex items-center gap-3 px-5 py-2 pr-14'}>
      <button type="button" aria-label="Focus message input" title="Focus message input"
        className="relative rounded-full shrink-0 cursor-pointer motion-safe:transition-[width,height] duration-300 focus-visible:outline-2 focus-visible:outline-offset-4"
        style={{
          width: empty ? 'clamp(176px, 25vh, 224px)' : 40,
          height: empty ? 'clamp(176px, 25vh, 224px)' : 40,
          boxShadow: empty ? '0 10px 48px #5366f52b, 0 1px 8px #417dff30' : '0 2px 10px #5366f52b',
        }}
        onClick={() => document.getElementById('chat-composer')?.focus()}>
        <Player phase={visual} paused={paused} />
      </button>
      <div className="flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>
        {Icon && <Icon size={14} aria-hidden="true" />}
        <span>{phase}</span>
        {problem && <button type="button" className="underline cursor-pointer"
          onClick={() => navigate('/settings')}>Settings</button>}
      </div>
      <span className="sr-only" role="status" aria-live="polite">{announcement}</span>
    </div>
  );
}
