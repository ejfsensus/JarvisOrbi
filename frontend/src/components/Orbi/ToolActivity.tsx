import { useMemo, useState } from 'react';
import { Check, ChevronDown, CircleAlert, CircleCheck, CircleDashed, Copy, Loader, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import type { ToolCallInfo } from '../../types';
import { formatMs, highlight, toText } from './tool-format';

const states = {
  running: { label: 'Running', icon: Loader },
  success: { label: 'Complete', icon: CircleCheck },
  error: { label: 'Failed', icon: CircleAlert },
  interrupted: { label: 'Incomplete', icon: CircleDashed },
};

function Payload({ label, value }: { label: string; value: unknown }) {
  const [copied, setCopied] = useState(false);
  const { text, json } = useMemo(() => toText(value), [value]);
  // Keep large results scrollable without producing thousands of DOM nodes.
  const body = useMemo(() => json && text.length <= 12000 ? highlight(text) : text, [json, text]);
  return (
    <div className="orbi-payload">
      <button type="button" aria-label={`Copy ${label.toLowerCase()}`} onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          toast.error('Unable to copy. Select the text to copy it manually.');
        }
      }}>
        {copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}
      </button>
      <strong>{label}</strong>
      <pre dir="ltr" tabIndex={0}>{body}</pre>
    </div>
  );
}

function Call({ call, live }: { call: ToolCallInfo; live: boolean }) {
  const [open, setOpen] = useState(false);
  const status = !live && call.status === 'running' ? 'interrupted' : call.status;
  const { icon: Icon, label } = states[status];
  return (
    <details className="orbi-call" data-state={status} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <Icon size={15} />
        <code>{call.tool}</code>
        <span>{label}</span>
        {/* The tool bus emits time.perf_counter() deltas in seconds. */}
        {typeof call.latency === 'number' && Number.isFinite(call.latency) && call.latency >= 0 && <time>{formatMs(call.latency * 1000)}</time>}
        <ChevronDown size={14} />
      </summary>
      {open && <DetailsBody call={call} />}
    </details>
  );
}

function DetailsBody({ call }: { call: ToolCallInfo }) {
  return (
    <>
      {call.arguments && <Payload value={call.arguments} label="Arguments" />}
      {call.result != null && <Payload value={call.result} label={call.status === 'error' ? 'Error' : 'Result'} />}
      {!call.arguments && call.result == null && <p className="px-3 pb-3">No details available.</p>}
    </>
  );
}

export function ToolActivity({ calls, live }: { calls: ToolCallInfo[]; live: boolean }) {
  const pending = calls.filter((c) => c.status === 'running').length;
  const failed = calls.filter((c) => c.status === 'error').length;
  const [expanded, setExpanded] = useState<boolean>();
  const open = expanded ?? (live || failed > 0);
  const rows = calls.map((call) => <Call key={call.id} call={call} live={live} />);
  return (
    <section className="orbi-tools" aria-label="Tool activity">
      {calls.length === 1 ? rows : <>
        <button type="button" aria-expanded={open} onClick={() => setExpanded(!open)}>
          <Wrench size={14} />
          <strong>{calls.length} tool calls</strong>
          {pending > 0 && <span>{pending} {live ? 'running' : 'incomplete'}</span>}
          {failed > 0 && <span>{failed} failed</span>}
          <ChevronDown size={14} />
        </button>
        {open && rows}
      </>}
    </section>
  );
}
