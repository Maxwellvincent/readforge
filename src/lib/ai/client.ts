import Anthropic from "@anthropic-ai/sdk";

/**
 * Which LLM the app talks to. Everything goes through the Anthropic SDK,
 * because both providers speak the Anthropic Messages format.
 *
 * - Ollama cloud: set OLLAMA_API_KEY (and OLLAMA_MODEL, a name from
 *   https://ollama.com/api/tags, e.g. "gemma4:31b"; no "-cloud" suffix).
 * - Anthropic: set ANTHROPIC_API_KEY (and optionally ANTHROPIC_MODEL /
 *   ANTHROPIC_BASE_URL for any other Anthropic-compatible endpoint).
 *
 * If both are set, Ollama wins unless AI_PROVIDER=anthropic.
 * OLLAMA_BASE_URL can point at a local server (http://localhost:11434) in dev.
 */
export type Provider = "ollama" | "anthropic";

export function resolveProvider(env: NodeJS.ProcessEnv = process.env): Provider | null {
  const forced = env.AI_PROVIDER?.toLowerCase();
  if (forced === "ollama" || forced === "anthropic") return forced;
  if (env.OLLAMA_API_KEY || env.OLLAMA_BASE_URL) return "ollama";
  if (env.ANTHROPIC_API_KEY) return "anthropic";
  return null;
}

export function resolveConfig(env: NodeJS.ProcessEnv = process.env) {
  const provider = resolveProvider(env);
  if (provider === "ollama") {
    return {
      provider,
      apiKey: env.OLLAMA_API_KEY || "ollama", // local server ignores the key
      baseURL: env.OLLAMA_BASE_URL || "https://ollama.com",
      model: env.OLLAMA_MODEL || "gemma4:31b",
    };
  }
  return {
    provider,
    apiKey: env.ANTHROPIC_API_KEY,
    baseURL: env.ANTHROPIC_BASE_URL || undefined,
    model: env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
  };
}

const config = resolveConfig();

export const llm = new Anthropic({ apiKey: config.apiKey ?? "missing", baseURL: config.baseURL });
export const MODEL = config.model;
export const PROVIDER = config.provider;

export function hasLLM(): boolean {
  return PROVIDER !== null;
}

/** Plain text from a Messages response, ignoring thinking blocks. */
export function textOf(content: Anthropic.Messages.ContentBlock[]): string {
  return content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

/** Strips reasoning that some models (DeepSeek, Qwen) put inline as <think> tags. */
function stripThink(s: string): string {
  return s.replace(/<think>[\s\S]*?<\/think>/gi, "").replace(/^[\s\S]*<\/think>/i, "");
}

export interface Generated {
  text: string;
  thinking: string;
  stopReason: string | null;
}

/**
 * One call to the model. On Ollama, thinking is switched off: reasoning models
 * otherwise spend the token budget thinking and return little or no text.
 */
export async function generate(opts: { system: string; prompt: string; maxTokens: number }): Promise<Generated> {
  const response = await llm.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens,
    system: opts.system,
    messages: [{ role: "user", content: opts.prompt }],
    ...(PROVIDER === "ollama" ? { thinking: { type: "disabled" as const } } : {}),
  });
  const thinking = response.content.map((b) => (b.type === "thinking" ? b.thinking : "")).join("");
  return { text: stripThink(textOf(response.content)).trim(), thinking, stopReason: response.stop_reason ?? null };
}

/**
 * Finds the first complete JSON object or array in model output: ignores code
 * fences, <think> blocks and chatter before or after, and tolerates trailing commas.
 */
export function extractJSON<T>(raw: string): T | undefined {
  const s = stripThink(raw).replace(/```(?:json)?/gi, "");
  for (let start = 0; start < s.length; start++) {
    const open = s[start];
    if (open !== "{" && open !== "[") continue;
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = start; i < s.length; i++) {
      const c = s[i];
      if (inStr) {
        if (esc) esc = false;
        else if (c === "\\") esc = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        depth--;
        if (depth === 0) {
          const chunk = s.slice(start, i + 1);
          for (const attempt of [chunk, chunk.replace(/,\s*([}\]])/g, "$1")]) {
            try {
              return JSON.parse(attempt) as T;
            } catch {
              /* try the next form */
            }
          }
          break; // not valid JSON from this start; look for the next brace
        }
      }
    }
  }
  return undefined;
}
