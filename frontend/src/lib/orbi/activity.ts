import { create } from 'zustand';
import type { SpeechState } from '../../hooks/useSpeech';

export type Phase = 'Setup' | 'Offline' | 'Failed' | 'Waiting' | 'Listening' | 'Transcribing'
  | 'Thinking' | 'Searching' | 'Working' | 'Writing' | 'Speaking' | 'Success'
  | 'Idle' | 'Resting' | 'Dreaming';

type Turn = {
  id: string;
  chat: string;
  searches: number;
  tools: number;
  output: boolean;
  terminal?: 'Failed' | 'Success';
};

type Fact = 'search' | 'result' | 'tool' | 'return' | 'output' | 'failure'
  | 'researchDone' | 'end' | 'cancel' | 'settle';

export function reduceTurn(turn: Turn | null, id: string, fact: Fact): Turn | null {
  if (!turn || turn.id !== id) return turn;
  if (fact === 'cancel') return null;
  if (turn.terminal) return fact === 'settle' && turn.terminal === 'Success' ? null : turn;
  switch (fact) {
    case 'search': return { ...turn, searches: turn.searches + 1 };
    case 'result': return { ...turn, searches: Math.max(0, turn.searches - 1) };
    case 'tool': return { ...turn, tools: turn.tools + 1 };
    case 'return': return { ...turn, tools: Math.max(0, turn.tools - 1) };
    case 'output': return turn.output ? turn : { ...turn, output: true };
    case 'failure': return { ...turn, terminal: 'Failed' };
    // Only the research protocol explicitly confirms a successful run.
    case 'researchDone': return turn.output && !turn.searches && !turn.tools
      ? { ...turn, terminal: 'Success' } : null;
    case 'end': return null;
    case 'settle': return turn;
  }
}

interface Activity {
  voice?: 'Waiting' | 'Listening' | 'Transcribing' | 'Failed';
  voiceActive?: boolean;
  turn: Turn | null;
  speech: SpeechState;
  reachable: boolean | null;
}

export const useActivity = create<Activity>(() => ({
  turn: null, speech: 'idle', reachable: null,
}));

export function phaseFor({ turn, speech, reachable, voice }: Activity, chat: string | null,
                         hasModel: boolean, speaking: boolean, resting: boolean): Phase {
  if (speech === 'recording') return 'Listening';
  if (voice) return voice;
  if (reachable === false) return 'Offline';
  if (!hasModel) return 'Setup';
  const current = turn?.chat === chat ? turn : null;
  if (current?.terminal === 'Failed') return 'Failed';
  if (speech === 'transcribing') return 'Transcribing';
  if (current && !current.terminal) {
    if (current.searches) return 'Searching';
    if (current.tools) return 'Working';
    if (current.output) return 'Writing';
    return 'Thinking';
  }
  if (speaking) return 'Speaking';
  if (current?.terminal === 'Success') return 'Success';
  return resting ? 'Resting' : 'Idle';
}

let flare: ReturnType<typeof setTimeout> | undefined;
export function settleSuccess() {
  const { turn } = useActivity.getState();
  if (turn?.terminal === 'Success') useActivity.setState({ turn: null });
}

export function beginTurn(id: string, chat: string, signal: AbortSignal) {
  clearTimeout(flare);
  useActivity.setState({ voice: undefined, turn: { id, chat, searches: 0, tools: 0, output: false } });
  const publish = (fact: Fact) => {
    const before = useActivity.getState().turn;
    const turn = reduceTurn(before, id, fact);
    if (turn === before) return;
    useActivity.setState({ turn });
    if (turn?.terminal === 'Success') flare = setTimeout(() => publish('settle'), 2600);
  };
  signal.addEventListener('abort', () => publish('cancel'), { once: true });
  return publish;
}

const retrieval = new Set(['web_search', 'memory_search', 'knowledge_search', 'search']);
export function toolFact(tool: string, starting: boolean): Fact {
  return retrieval.has(tool) ? (starting ? 'search' : 'result') : (starting ? 'tool' : 'return');
}
