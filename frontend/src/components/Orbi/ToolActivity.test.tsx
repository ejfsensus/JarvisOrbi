import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ToolCallInfo } from '../../types';
import { ToolActivity } from './ToolActivity';
import { highlight, toText } from './tool-format';

const search: ToolCallInfo = {
  id: 'a', tool: 'web_search', arguments: '{"query":"private"}', status: 'running',
};
const complete: ToolCallInfo = { ...search, id: 'b', status: 'success', latency: 0.215 };

function render(calls: ToolCallInfo[], live = false) {
  return renderToStaticMarkup(<ToolActivity calls={calls} live={live} />);
}

describe('Orbi tool activity', () => {
  it('only shows active work for a live reply', () => {
    expect(render([search], true)).toContain('Running');
    expect(render([search])).toContain('Incomplete');
    expect(render([search, complete])).toContain('1 incomplete');
  });

  it('uses seconds from chat events and defers payload rendering until opened', () => {
    const html = render([complete]);
    expect(html).toContain('215ms');
    expect(html).not.toContain('private');
    expect(render([{ ...complete, latency: 63.1 }])).toContain('1m 03s');
    expect(render([{ ...complete, latency: undefined }])).not.toContain('<time>');
  });

  it('collapses completed groups and makes failures immediately discoverable', () => {
    const group = render([{ ...search, status: 'success' }, complete]);
    expect(group).toContain('aria-expanded="false"');
    expect(group).toContain('2 tool calls');
    const failed = render([{ ...search, status: 'error' }, complete]);
    expect(failed).toContain('aria-expanded="true"');
    expect(failed).toContain('1 failed');
    expect(failed).toContain('Failed');
  });

  it('escapes highlighted JSON and retains malformed text as received', () => {
    const input = '{"ok":true,"text":"<script>alert(1)</script>","size":-5}';
    const { text, json } = toText(input);
    expect(json).toBe(true);
    const html = renderToStaticMarkup(<pre>{highlight(text)}</pre>);
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(toText('  [unfinished')).toEqual({ text: '  [unfinished', json: false });
  });
});
