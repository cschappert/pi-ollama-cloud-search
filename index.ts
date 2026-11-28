import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { Type } from "@sinclair/typebox";

// Ollama web tools for pi. Cloud-direct fork of @ollama/pi-web-search 0.0.5.
//
// Default target: https://ollama.com/api/web_search and /api/web_fetch, authenticated
// with an Ollama API key from pi's auth store or OLLAMA_API_KEY. No local daemon needed.
//
// Set PI_OLLAMA_BASE_URL=http://localhost:11434 to use a local daemon instead. Loopback
// targets switch to the /api/experimental/* paths and the API key becomes optional.

interface SearchResponse {
  results?: Array<{
    title: string;
    url: string;
    content: string;
  }>;
}

interface FetchResponse {
  title?: string;
  content?: string;
  links?: string[] | null;
}

interface Target {
  baseUrl: string;
  searchPath: string;
  fetchPath: string;
  isLocal: boolean;
}

interface KeyResolver {
  modelRegistry: {
    getApiKeyForProvider(provider: string): Promise<string | undefined>;
  };
}

const DEFAULT_BASE_URL = "https://ollama.com";
const PROVIDER_ID = "ollama";

function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    hostname.startsWith("127.")
  );
}

function resolveTarget(): Target {
  const raw = process.env.PI_OLLAMA_BASE_URL?.trim() || DEFAULT_BASE_URL;
  const baseUrl = raw.replace(/\/+$/, "");

  let isLocal = false;
  try {
    isLocal = isLoopbackHost(new URL(baseUrl).hostname);
  } catch {
    isLocal = false;
  }

  return {
    baseUrl,
    isLocal,
    searchPath: isLocal ? "/api/experimental/web_search" : "/api/web_search",
    fetchPath: isLocal ? "/api/experimental/web_fetch" : "/api/web_fetch",
  };
}

async function resolveApiKey(ctx: KeyResolver): Promise<string | undefined> {
  try {
    const key = await ctx.modelRegistry.getApiKeyForProvider(PROVIDER_ID);
    if (key?.trim()) return key.trim();
  } catch {
    // fall through to the environment
  }
  return process.env.OLLAMA_API_KEY?.trim() || undefined;
}

function missingKeyError(): Error {
  return new Error(
    "No Ollama API key found. Configure one in pi with /login, add it to ~/.pi/agent/auth.json, " +
      "or export OLLAMA_API_KEY. Create keys at https://ollama.com/settings/keys. " +
      "To use a local daemon instead, set PI_OLLAMA_BASE_URL=http://localhost:11434.",
  );
}

function authError(target: Target): Error {
  if (target.isLocal) {
    return new Error("Unauthorized. Run `ollama signin` to authenticate against your local Ollama daemon.");
  }
  return new Error(
    "Unauthorized: Ollama rejected the API key. Check the key configured in pi (/login or " +
      "~/.pi/agent/auth.json) or OLLAMA_API_KEY, and create a new one at https://ollama.com/settings/keys.",
  );
}

async function requestJson(
  target: Target,
  path: string,
  body: unknown,
  apiKey: string | undefined,
  signal: AbortSignal | undefined,
  label: string,
): Promise<unknown> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  let response: Response;
  try {
    response = await fetch(`${target.baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    const reason = error instanceof Error ? error.message : String(error);
    const hint = target.isLocal
      ? " Make sure your local Ollama daemon is running."
      : " Check network access to ollama.com.";
    throw new Error(`${label} could not reach ${target.baseUrl}${path} (${reason}).${hint}`);
  }

  if (!response.ok) {
    if (response.status === 401) throw authError(target);
    const errorText = await response.text().catch(() => "");
    throw new Error(`${label} API error (status ${response.status}): ${errorText || response.statusText}`);
  }

  try {
    return await response.json();
  } catch {
    throw new Error(`${label} API returned a response that is not valid JSON.`);
  }
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "web_search",
    label: "Web Search",
    description:
      "Search the web for real-time information using Ollama's web_search API. Talks to " +
      "https://ollama.com by default with your Ollama API key; set PI_OLLAMA_BASE_URL to use a " +
      "local Ollama daemon instead.",
    parameters: Type.Object({
      query: Type.String({ description: "The search query to execute" }),
      max_results: Type.Optional(
        Type.Number({
          description: "Maximum number of search results to return (default: 5)",
          default: 5,
        }),
      ),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const target = resolveTarget();
      const maxResults = params.max_results ?? 5;

      const apiKey = await resolveApiKey(ctx);
      if (!apiKey && !target.isLocal) throw missingKeyError();

      const data = (await requestJson(
        target,
        target.searchPath,
        { query: params.query, max_results: maxResults },
        apiKey,
        signal,
        "Search",
      )) as SearchResponse;

      const results = Array.isArray(data.results) ? data.results : [];
      const formatted = results
        .map((r, i) => `${i + 1}. ${r.title}\n   URL: ${r.url}\n   ${r.content}`)
        .join("\n\n");

      return {
        content: [{ type: "text" as const, text: formatted || "No results found." }],
        details: { results: data.results },
      };
    },
  });

  pi.registerTool({
    name: "web_fetch",
    label: "Web Fetch",
    description:
      "Fetch and extract text content from a web page URL using Ollama's web_fetch API. Talks to " +
      "https://ollama.com by default with your Ollama API key; set PI_OLLAMA_BASE_URL to use a " +
      "local Ollama daemon instead.",
    parameters: Type.Object({
      url: Type.String({ description: "URL to fetch and extract content from" }),
    }),
    async execute(_toolCallId, params, signal, _onUpdate, ctx) {
      const target = resolveTarget();

      const apiKey = await resolveApiKey(ctx);
      if (!apiKey && !target.isLocal) throw missingKeyError();

      const data = (await requestJson(
        target,
        target.fetchPath,
        { url: params.url },
        apiKey,
        signal,
        "Fetch",
      )) as FetchResponse;

      const links = data.links ?? [];
      const formatted = [
        `Title: ${data.title ?? ""}`,
        "",
        "Content:",
        data.content ?? "",
        "",
        `Links found: ${links.length}`,
        ...links.slice(0, 10).map((l) => `  - ${l}`),
      ].join("\n");

      return {
        content: [{ type: "text" as const, text: formatted }],
        details: {
          title: data.title,
          content: data.content,
          links: data.links,
        },
      };
    },
  });
}
