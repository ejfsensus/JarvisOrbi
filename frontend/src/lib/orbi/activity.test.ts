import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { beginTurn, phaseFor, toolFact, useActivity } from './activity';

beforeEach(() => {
  vi.useFakeTimers();
  useActivity.setState({ turn: null, reachable: true, speech: 'idle' });
});
afterEach(() => { vi.useRealTimers(); });

const phase = (chat = 'a') => phaseFor(useActivity.getState(), chat, true, false, false);
const start = (id = '1', controller = new AbortController()) => beginTurn(id, 'a', controller.signal);

it('waits for actual output and counts overlapping searches and tools', () => {
  const send = start();
  vi.advanceTimersByTime(30000);
  expect(phase()).toBe('Thinking');
  send(toolFact('code', true));
  send(toolFact('code', true));
  send('search');
  send('search');
  send('result');
  expect(phase()).toBe('Searching');
  send('result');
  send(toolFact('code', false));
  expect(phase()).toBe('Working');
  send('return');
  expect(phase()).toBe('Thinking');
  send('output');
  send('tool');
  expect(phase()).toBe('Working');
  send('return');
  expect(phase()).toBe('Writing');
  expect(phase('other')).toBe('Idle');
  send('end');
  expect(phase()).toBe('Idle');
});

it('requires research completion with output, preempts and fences stale flares', () => {
  const a = start();
  a('search'); a('result'); a('output'); a('researchDone');
  expect(phase()).toBe('Success');
  vi.advanceTimersByTime(1000);
  const b = start('2');
  a('failure');
  expect(phase()).toBe('Thinking');
  b('output'); b('researchDone');
  vi.advanceTimersByTime(1700);
  expect(phase()).toBe('Success');
  vi.advanceTimersByTime(1000);
  expect(phase()).toBe('Idle');
  start('3')('researchDone');
  expect(phase()).toBe('Idle');
});

it('never treats abort, stream close, typed errors or speech as success', () => {
  const controller = new AbortController();
  const send = start('1', controller);
  send('output'); controller.abort(); send('researchDone');
  expect(phase()).toBe('Idle');
  const failed = start('2');
  failed('output'); failed('failure'); failed('end'); failed('researchDone');
  expect(phase()).toBe('Failed');
  expect(phaseFor(useActivity.getState(), 'b', true, true, false)).toBe('Speaking');
  useActivity.setState({ speech: 'recording', reachable: false });
  expect(phase()).toBe('Listening');
  useActivity.setState({ speech: 'idle' });
  expect(phase()).toBe('Offline');
});
