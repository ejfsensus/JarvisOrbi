import { useEffect, useRef, useState } from 'react';
import { CircleDot } from 'lucide-react';
import type { Phase } from '../../lib/orbi/activity';

const base = '/orbi/v1';
const clips: Record<Phase, string> = {
  Setup: 'resting', Offline: 'resting', Failed: 'resting', Listening: 'listening',
  Transcribing: 'transcribing', Thinking: 'thinking', Working: 'working', Searching: 'searching',
  Speaking: 'speaking', Writing: 'composing', Success: 'success', Idle: 'idle', Waiting: 'waiting',
  Resting: 'resting', Dreaming: 'dreaming',
};

let registration: Promise<void> | undefined;
function register() {
  return registration ??= new Promise<void>((resolve, reject) => {
    // Older WebKit can render the poster without parsing the classic script.
    if (!window.customElements || !('hasOwn' in Object) || !Element.prototype.animate ||
        !CSS.supports('aspect-ratio', '1') || !document.createElement('video').canPlayType('video/mp4')) {
      reject();
      return;
    }
    const script = document.createElement('script');
    const timeout = setTimeout(reject, 5000);
    script.onerror = () => reject();
    script.onload = () => {
      clearTimeout(timeout);
      customElements.whenDefined('orbi-player').then(() => resolve());
      if (!customElements.get('orbi-player')) reject();
    };
    script.src = base + '/orbi.js';
    document.head.appendChild(script);
  });
}

function setClip(player: HTMLElement, clip: string) {
  player.toggleAttribute('once', ['thinking', 'working', 'success'].includes(clip));
  player.setAttribute('state', clip);
}

export function Player({ phase, paused }: { phase: Phase; paused: boolean }) {
  const clip = clips[phase];
  const host = useRef<HTMLSpanElement>(null);
  const [broken, setBroken] = useState('');
  const [posterError, setPosterError] = useState('');
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [hidden, setHidden] = useState(document.hidden);
  const still = paused || reduced || hidden || broken === clip ||
    phase === 'Offline' || phase === 'Setup' || phase === 'Failed';

  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => setReduced(query.matches);
    const visibility = () => setHidden(document.hidden);
    query.addListener(change);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      query.removeListener(change);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useEffect(() => {
    const root = host.current!;
    if (still) return;
    let disposed = false;
    register().then(() => {
      if (disposed) return;
      const player = document.createElement('orbi-player');
      player.style.cssText = 'width:100%;height:100%';
      setClip(player, root.dataset.clip!);
      root.appendChild(player);
    }).catch(() => { if (!disposed) setBroken(root.dataset.clip!); });
    return () => {
      disposed = true;
      root.firstElementChild?.remove();
    };
  }, [still]);

  useEffect(() => {
    if (still) return;
    const root = host.current!;
    const fail = () => setBroken(clip);
    const timeout = setTimeout(() => {
      const player = root.firstElementChild;
      const video = player?.shadowRoot?.querySelector<HTMLVideoElement>('video:last-child');
      if (!player?.hasAttribute('data-playing') && !video?.ended) fail();
    }, 5500);
    root.addEventListener('orberror', fail);
    if (root.firstElementChild) setClip(root.firstElementChild as HTMLElement, clip);
    return () => {
      clearTimeout(timeout);
      root.removeEventListener('orberror', fail);
    };
  }, [clip, still]);

  return (
    <span aria-hidden="true" className="absolute inset-0 grid place-items-center rounded-full bg-[#080e27] text-sky-200">
      <CircleDot size="54%" />
      {posterError !== clip && <img alt="" className="absolute inset-0 size-full rounded-full"
        src={base + '/media/' + clip + '.webp'} onError={() => setPosterError(clip)} />}
      <span ref={host} data-clip={clip} className="absolute inset-0" />
    </span>
  );
}
