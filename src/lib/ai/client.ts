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
