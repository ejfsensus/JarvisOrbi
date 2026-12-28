import { expect, it, vi } from 'vitest';
import { streamChat } from './sse';

vi.mock('./api', () => ({ getBase: () => '', authHeaders: () => ({}) }));
vi.mock('./timezone', () => ({ timeZoneHeaders: () => ({}) }));

it('keeps a named event across split reads and clears it after the data line', async () => {
  const body = new ReadableStream({
    start(controller) {
      for (const line of ['event: tool_call_start\r\n', 'da', 'ta: {}\r\n\r\ndata: {}\n', 'data: [DONE]\r\n']) {
        controller.enqueue(new TextEncoder().encode(line));
      }
      controller.close();
    },
  });
  const fetch = vi.fn(async () => new Response(body));
  vi.stubGlobal('fetch', fetch);
  try {
    const events = [];
    for await (const event of streamChat({ model: 'test', messages: [], stream: true })) events.push(event);
    expect(events).toEqual([{ event: 'tool_call_start', data: '{}' }, { event: undefined, data: '{}' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
