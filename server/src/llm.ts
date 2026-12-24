/** Gemini, Groq, OpenRouter and any other OpenAI-compatible service speak the same chat format. */
interface Provider { name: string; url: string; key: string; model: string; restingUntil: number }

export class Llm {
  private providers: Provider[] = [];

  constructor(env: NodeJS.ProcessEnv = process.env) {
    const add = (name: string, url: string, key: string | undefined, model: string) => {
      if (key) this.providers.push({ name, url: url.replace(/\/$/, ''), key, model, restingUntil: 0 });
    };
    if (env.AI_BASE_URL) add('custom', env.AI_BASE_URL, env.AI_API_KEY || 'none', env.AI_MODEL || 'default');
    add('gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', env.GEMINI_API_KEY, env.GEMINI_MODEL || 'gemini-3.8-flash');
    add('groq', 'https://api.groq.com/openai/v1', env.GROQ_API_KEY, env.GROQ_MODEL || 'openai/gpt-oss-20b');
    add('openrouter', 'https://openrouter.ai/api/v1', env.OPENROUTER_API_KEY, env.OPENROUTER_MODEL || 'openai/gpt-oss-20b');
  }

  get enabled() { return this.providers.length > 0; }
  get names() { return this.providers.map((p) => `${p.name} (${p.model})`); }

  /** Asks for a JSON object, trying each provider in turn. Returns null when none can answer in time. */
  async json(system: string, user: unknown, timeoutMs: number): Promise<any | null> {
    const deadline = Date.now() + timeoutMs;
    for (const p of this.providers) {
      const left = deadline - Date.now();
      if (left < 300) break;
      if (p.restingUntil > Date.now()) continue;
      try {
        const res = await fetch(`${p.url}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${p.key}` },
          signal: AbortSignal.timeout(left),
          body: JSON.stringify({
            model: p.model, temperature: 0.4, max_tokens: 1500, reasoning_effort: 'low',
            messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) }],
          }),
        });
        if (!res.ok) {
          const wait = Number(res.headers.get('retry-after')) || (res.status === 429 ? 60 : 30);
          p.restingUntil = Date.now() + Math.min(wait, 600) * 1000;
          console.error(`AI ${p.name}: HTTP ${res.status}, resting ${wait}s. ${(await res.text()).slice(0, 200)}`);
          continue;
        }
        const body: any = await res.json();
        const text: string = body.choices?.[0]?.message?.content ?? '';
        return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
      } catch (e) {
        console.error(`AI ${p.name}: ${(e as Error).message}`);
      }
    }
    return null;
  }
}
