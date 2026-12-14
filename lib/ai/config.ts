export type AiProviderKind = "gemini" | "groq" | "openai" | "omniroute";

export interface AiGatewayConfig {
  providerName?: AiProviderKind;
  baseUrl: string;
  apiKey?: string;
  defaultModel: string;
  defaultTimeoutMs: number;
  defaultMaxRetries: number;
  initialBackoffMs: number;
  backoffFactor: number;
}

export const MODEL_ROUTES = {
  AUTO: "auto",
  REASONING: "auto/reasoning",
  VISION: "auto/vision",
  MULTIMODAL: "auto/multimodal",
  FAST: "auto/fast",
  CHEAP: "auto/cheap",
} as const;

export type ModelRoute = (typeof MODEL_ROUTES)[keyof typeof MODEL_ROUTES] | string;

function parseCommonGatewayConfig() {
  const defaultTimeoutMs = parseInt(process.env.OMNIROUTE_DEFAULT_TIMEOUT_MS || "28000", 10);
  const defaultMaxRetries = parseInt(process.env.OMNIROUTE_MAX_RETRIES || "1", 10);
  const initialBackoffMs = parseInt(process.env.OMNIROUTE_INITIAL_BACKOFF_MS || "500", 10);
  const backoffFactor = parseFloat(process.env.OMNIROUTE_BACKOFF_FACTOR || "2");

  return {
    defaultTimeoutMs: Number.isNaN(defaultTimeoutMs) ? 28000 : defaultTimeoutMs,
    defaultMaxRetries: Number.isNaN(defaultMaxRetries) ? 1 : defaultMaxRetries,
    initialBackoffMs: Number.isNaN(initialBackoffMs) ? 500 : initialBackoffMs,
    backoffFactor: Number.isNaN(backoffFactor) ? 2 : backoffFactor,
  };
}

export function getOmniRouteConfig(overrides?: Partial<AiGatewayConfig>): AiGatewayConfig {
  const common = parseCommonGatewayConfig();
  const envBaseUrl = process.env.OMNIROUTE_BASE_URL || "http://localhost:20128/v1";
  const baseUrl = envBaseUrl.replace(/\/+$/, "");
  const apiKey = process.env.OMNIROUTE_API_KEY || undefined;
  const defaultModel = process.env.OMNIROUTE_DEFAULT_MODEL || MODEL_ROUTES.AUTO;

  return {
    providerName: overrides?.providerName ?? "omniroute",
    baseUrl: (overrides?.baseUrl ?? baseUrl).replace(/\/+$/, ""),
    apiKey: overrides?.apiKey ?? apiKey,
    defaultModel: overrides?.defaultModel ?? defaultModel,
    defaultTimeoutMs: overrides?.defaultTimeoutMs ?? common.defaultTimeoutMs,
    defaultMaxRetries: overrides?.defaultMaxRetries ?? common.defaultMaxRetries,
    initialBackoffMs: overrides?.initialBackoffMs ?? common.initialBackoffMs,
    backoffFactor: overrides?.backoffFactor ?? common.backoffFactor,
  };
}

export function hasOmniRouteFallbackConfig(): boolean {
  return Boolean(process.env.OMNIROUTE_API_KEY || process.env.OMNIROUTE_BASE_URL);
}

export function getAiGatewayConfig(overrides?: Partial<AiGatewayConfig>): AiGatewayConfig {
  const common = parseCommonGatewayConfig();

  // Respect explicit caller overrides (e.g. tests constructing OmniRouteProvider with baseUrl)
  if (overrides?.baseUrl || overrides?.providerName === "omniroute") {
    return getOmniRouteConfig(overrides);
  }

  const forceOmniroute = process.env.AI_PROVIDER === "omniroute";
  let detected: Pick<AiGatewayConfig, "providerName" | "baseUrl" | "apiKey" | "defaultModel"> | null = null;

  if (!forceOmniroute) {
    if (process.env.GEMINI_API_KEY) {
      detected = {
        providerName: "gemini",
        baseUrl: (
          process.env.GEMINI_BASE_URL ||
          "https://generativelanguage.googleapis.com/v1beta/openai"
        ).replace(/\/+$/, ""),
        apiKey: process.env.GEMINI_API_KEY,
        defaultModel: process.env.GEMINI_EVAL_MODEL || "gemini-3.5-flash-lite",
      };
    } else if (process.env.GROQ_API_KEY) {
      detected = {
        providerName: "groq",
        baseUrl: (process.env.GROQ_BASE_URL || "https://api.groq.com/openai/v1").replace(
          /\/+$/,
          ""
        ),
        apiKey: process.env.GROQ_API_KEY,
        defaultModel: process.env.GROQ_EVAL_MODEL || "llama-3.3-70b-versatile",
      };
    } else if (process.env.OPENAI_API_KEY) {
      detected = {
        providerName: "openai",
        baseUrl: (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(
          /\/+$/,
          ""
        ),
        apiKey: process.env.OPENAI_API_KEY,
        defaultModel: process.env.OPENAI_EVAL_MODEL || "gpt-4.1-mini",
      };
    }
  }

  if (!detected) {
    return getOmniRouteConfig(overrides);
  }

  return {
    providerName: overrides?.providerName ?? detected.providerName,
    baseUrl: (overrides?.baseUrl ?? detected.baseUrl).replace(/\/+$/, ""),
    apiKey: overrides?.apiKey ?? detected.apiKey,
    defaultModel: overrides?.defaultModel ?? detected.defaultModel,
    defaultTimeoutMs: overrides?.defaultTimeoutMs ?? common.defaultTimeoutMs,
    defaultMaxRetries: overrides?.defaultMaxRetries ?? common.defaultMaxRetries,
    initialBackoffMs: overrides?.initialBackoffMs ?? common.initialBackoffMs,
    backoffFactor: overrides?.backoffFactor ?? common.backoffFactor,
  };
}

const VIRTUAL_ROUTE_SET = new Set<string>(Object.values(MODEL_ROUTES));

/**
 * Maps internal virtual route aliases (e.g. `auto`, `auto/fast`, `auto/vision`)
 * to the active direct provider's concrete model ID, while leaving OmniRoute
 * virtual routes and explicit model IDs untouched.
 */
export function resolveProviderModel(model: string, config: AiGatewayConfig): string {
  const provider = config.providerName || "omniroute";
  if (provider === "omniroute" || !VIRTUAL_ROUTE_SET.has(model)) {
    return model;
  }

  if (provider === "gemini") {
    if (model === MODEL_ROUTES.VISION || model === MODEL_ROUTES.MULTIMODAL) {
      return (
        process.env.GEMINI_VISION_MODEL ||
        process.env.GEMINI_EVAL_MODEL ||
        "gemini-3.5-flash-lite"
      );
    }
    if (model === MODEL_ROUTES.AUTO || model === MODEL_ROUTES.REASONING) {
      return (
        process.env.GEMINI_FALLBACK_MODEL ||
        process.env.GEMINI_REASONING_MODEL ||
        "gemini-3.1-flash-lite"
      );
    }
    return process.env.GEMINI_EVAL_MODEL || "gemini-3.5-flash-lite";
  }

  if (provider === "groq") {
    if (model === MODEL_ROUTES.VISION || model === MODEL_ROUTES.MULTIMODAL) {
      return (
        process.env.GROQ_VISION_MODEL ||
        "meta-llama/llama-4-scout-17b-16e-instruct"
      );
    }
    return process.env.GROQ_EVAL_MODEL || "llama-3.3-70b-versatile";
  }

  if (provider === "openai") {
    if (model === MODEL_ROUTES.VISION || model === MODEL_ROUTES.MULTIMODAL) {
      return (
        process.env.OPENAI_VISION_MODEL ||
        process.env.OPENAI_EVAL_MODEL ||
        "gpt-4.1-mini"
      );
    }
    if (model === MODEL_ROUTES.REASONING) {
      return (
        process.env.OPENAI_REASONING_MODEL ||
        process.env.OPENAI_EVAL_MODEL ||
        "gpt-4.1-mini"
      );
    }
    return process.env.OPENAI_EVAL_MODEL || "gpt-4.1-mini";
  }

  return model;
}

/**
 * Combines a per-operation timeout signal with an optional caller AbortSignal so
 * downstream AI calls always respect whichever deadline arrives first.
 */
export function createBoundedAbortSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal
): AbortSignal | undefined {
  const perCallAbort =
    typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined;

  if (parentSignal && perCallAbort && typeof AbortSignal.any === "function") {
    return AbortSignal.any([parentSignal, perCallAbort]);
  }
  return parentSignal ?? perCallAbort;
}
