import { toast } from 'sonner';
import { getApiKey, getBase } from '../api';
import { streamChat } from '../sse';
import { generateId, useAppStore } from '../store';
import { useTtsStore } from '../tts';
import { beginTurn, toolFact, useActivity } from './activity';
import { runAudio } from './nativeVoice';

type Session = {
  controller: AbortController;
  finish?: () => void;
  replyId: string;
};

let current: Session | undefined;
let failureTimer: ReturnType<typeof setTimeout> | undefined;

export function cancelVoice() {
  if (!current) return;
  const session = current;
  current = undefined;
  session.controller.abort();
  const tts = useTtsStore.getState();
  if (tts.speakingId === session.replyId) tts.stop();
  useActivity.setState({ voice: undefined, voiceActive: false });
}

function reportError(error: unknown) {
  useActivity.setState({ voice: 'Failed' });
  clearTimeout(failureTimer);
  failureTimer = setTimeout(() => {
    if (useActivity.getState().voice === 'Failed') useActivity.setState({ voice: undefined });
  }, 10000);
  toast.error(error instanceof Error ? error.message : String(error), { duration: 10000 });
  void import('@tauri-apps/api/core').then(({ invoke }) => invoke('voice_settings')).catch(() => {});
}

export async function toggleVoice() {
  const activity = useActivity.getState();
  if (current) {
    if (activity.voice === 'Listening' && current.finish) {
      current.finish();
      current.finish = undefined;
    } else {
      cancelVoice();
    }
    return;
  }
  const app = useAppStore.getState();
  if (!app.settings.orbiPanel || app.settings.orbiHidden) return;
  if (app.streamState.isStreaming || app.modelLoading || activity.speech !== 'idle') {
    toast.info('Finish the current message or dictation first.');
    return;
  }
  if (!app.selectedModel) {
    reportError('Select a chat model in the main app first.');
    return;
  }
  const tts = useTtsStore.getState();
  if (tts.state !== 'idle') tts.stop();
  const session: Session = { controller: new AbortController(), replyId: generateId() };
  current = session;
  const { signal } = session.controller;
  const model = app.selectedModel;
  let chat = app.activeId;
  let creatingChat = false;
  clearTimeout(failureTimer);
  useActivity.setState({ voice: undefined, voiceActive: true, turn: null });
  const unsubscribe = useAppStore.subscribe((state) => {
    if (current !== session) return;
    if (state.selectedModel !== model || !state.settings.orbiPanel || state.settings.orbiHidden ||
        (!creatingChat && state.activeId !== chat)) cancelVoice();
  });
  signal.addEventListener('abort', unsubscribe, { once: true });

  try {
    const transcript = await runAudio<{ text: string }>(
      'listen_orbi', { apiKey: getApiKey() || null, apiUrl: getBase() }, signal,
      (event) => {
        if (current !== session) return;
        if (event === 'waiting') useActivity.setState({ voice: 'Waiting' });
        if (event === 'listening') useActivity.setState({ voice: 'Listening' });
        if (event === 'transcribing') useActivity.setState({ voice: 'Transcribing' });
      },
      (finish) => { session.finish = finish; },
    );
    if (current !== session) return;
    const content = transcript.text.trim();
    if (!content) throw new Error('No speech detected. Click Orbi to try again.');
    if (app.activeId !== useAppStore.getState().activeId) return;
    if (chat === null) {
      creatingChat = true;
      chat = app.createConversation(model);
      creatingChat = false;
    }
    app.addMessage(chat, { id: generateId(), role: 'user', content, timestamp: Date.now() });
    const messages = useAppStore.getState().messages.map(({ role, content }) => ({ role, content }));
    const publish = beginTurn(session.replyId, chat, signal);
    const { temperature, maxTokens } = app.settings;
    let answer = '';
    let finished = false;
    for await (const chunk of streamChat({ model, messages, stream: true, temperature, max_tokens: maxTokens }, signal)) {
      if (current !== session) return;
      if (chunk.event === 'error') throw new Error('The model could not answer. Check your inference source.');
      const data = JSON.parse(chunk.data);
      const choice = data.choices?.[0];
      if (data.error || choice?.finish_reason === 'error') throw new Error('Voice request failed.');
      if (chunk.event === 'tool_call_start' || chunk.event === 'tool_call_end') {
        publish(toolFact(data.tool, chunk.event === 'tool_call_start'));
      }
      if (choice?.delta?.content) {
        if (!answer) publish('output');
        answer += choice.delta.content;
      }
      if (choice?.finish_reason === 'stop' || choice?.finish_reason === 'length') {
        finished = true;
        break;
      }
    }
    if (current !== session) return;
    publish('end');
    if (!finished || !answer.trim()) throw new Error('The model returned an incomplete reply.');
    tts.markAutoSpoken(session.replyId);
    app.addMessage(chat, { id: session.replyId, role: 'assistant', content: answer, timestamp: Date.now() });
    await tts.speak(session.replyId, answer);
    const playback = useTtsStore.getState();
    if (current === session && playback.errorId === session.replyId) throw new Error(playback.error || 'Playback failed');
  } catch (error) {
    if (current !== session) return;
    session.controller.abort();
    if (error !== 'cancelled') reportError(error);
    else useActivity.setState({ voice: undefined });
  } finally {
    unsubscribe();
    if (current === session) {
      current = undefined;
      useActivity.setState({ voiceActive: false, voice: useActivity.getState().voice === 'Failed' ? 'Failed' : undefined });
    }
  }
}
