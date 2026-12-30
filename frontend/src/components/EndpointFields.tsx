import { useRef, useState } from 'react';

const providers = [
  { id: 'openai', label: 'OpenAI', url: 'https://api.openai.com/v1' },
  { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
  { id: 'groq', label: 'Groq', url: 'https://api.groq.com/openai/v1' },
  { id: 'other', label: 'Other remote API', url: '' },
];
const servers = [
  { id: 'lmstudio', label: 'LM Studio', url: 'http://localhost:1234/v1' },
  { id: 'vllm', label: 'vLLM', url: 'http://localhost:8000/v1' },
  { id: 'sglang', label: 'SGLang', url: 'http://localhost:30000/v1' },
  { id: 'llamacpp', label: 'llama.cpp', url: 'http://localhost:8080/v1' },
  { id: 'mlx', label: 'MLX', url: 'http://localhost:8080/v1' },
];
export const defaultEndpoint = { engine: 'lmstudio', host: servers[0].url, model: '', apiKey: '' };
type Endpoint = typeof defaultEndpoint;

function bareHost(host: string) {
  return host.trim().replace(/\/+$/, '').replace(/\/v1$/, '');
}

export function EndpointFields({ value, onChange, disabled }: {
  value: Endpoint;
  onChange: (value: Endpoint) => void;
  disabled?: boolean;
}) {
  const [models, setModels] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(false);
  const revision = useRef(0);
  const remote = value.engine === 'openai-compat';
  const provider = providers.find((p) => bareHost(p.url) === bareHost(value.host));
  const source = remote ? provider?.id ?? 'other' : value.engine;

  function update(next: Endpoint) {
    revision.current++;
    setLoading(false);
    setModels([]);
    setFeedback('');
    onChange(next);
  }

  function choose(id: string) {
    const server = servers.find((s) => s.id === id);
    const preset = server ?? providers.find((p) => p.id === id);
    update({ engine: server?.id ?? 'openai-compat', host: preset?.url ?? '', model: '', apiKey: '' });
  }

  async function loadModels() {
    const mine = ++revision.current;
    setLoading(true);
    setFeedback('');
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const ids = await invoke<string[]>('list_remote_models', {
        host: value.host.trim(), apiKey: value.apiKey.trim() || null,
      });
      if (mine !== revision.current) return;
      setModels(ids);
      setFeedback(ids.length ? 'Choose a model below or enter its exact ID.' : 'No models listed. Enter a model ID.');
    } catch (error) {
      if (mine === revision.current) setFeedback(String(error));
    } finally {
      if (mine === revision.current) setLoading(false);
    }
  }

  const field = 'block w-full mt-1.5 px-3 py-2 rounded-lg text-sm bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text)]';
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 text-xs font-medium text-[var(--color-text-secondary)]">
      <label>Server type
        <select aria-label="Server type" className={field} value={source} onChange={(e) => choose(e.target.value)}>
          <optgroup label="Remote providers">
            {providers.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </optgroup>
          <optgroup label="Local servers">
            {servers.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </optgroup>
        </select>
      </label>
      <label>Server URL
        <input aria-label="Server URL" type="url" required className={field} value={value.host}
          placeholder="https://provider.example/v1"
          onChange={(e) => update({ ...value, host: e.target.value, apiKey: '' })} />
      </label>
      <label>API key {remote ? '· saved securely for this URL' : '(optional)'}
        <input aria-label="API key" type="password" autoComplete="off" className={field}
          placeholder="Leave blank to reuse a saved key" value={value.apiKey}
          onChange={(e) => update({ ...value, apiKey: e.target.value })} />
      </label>
      {remote && <div>
        <p className="mb-2 font-normal">The provider receives chat history and voice transcripts.
          Use a base URL with OpenAI-compatible model listing and chat completions.</p>
        <button type="button" disabled={loading || !value.host.trim()}
          className="underline cursor-pointer disabled:opacity-50" onClick={loadModels}>
          {loading ? 'Checking provider…' : 'Check connection and list models'}
        </button>
        {feedback && <p role="status" className="mt-1">{feedback}</p>}
      </div>}
      <label>Model ID
        <input aria-label="Model ID" type="text" required className={field} value={value.model}
          placeholder={remote ? 'Provider model ID' : 'qwen2.5-7b-instruct'}
          list={models.length ? 'provider-models' : undefined}
          onChange={(e) => onChange({ ...value, model: e.target.value })} />
        {models.length > 0 && <datalist id="provider-models">
          {models.map((id) => <option key={id} value={id} />)}
        </datalist>}
      </label>
    </fieldset>
  );
}
