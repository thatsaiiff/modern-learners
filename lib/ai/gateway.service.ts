import {
  AiGatewayProvider,
  AiGatewayStructuredResponse,
  AiGatewayTextResponse,
  AiMessage,
  AiResponseMetadata,
  GenerateStructuredRequest,
  GenerateTextRequest,
  IAiGatewayService,
  ProviderChatParams,
  ProviderChatResult,
} from "./types";
import { OmniRouteProvider } from "./omniroute-provider";
import { parseAndValidateJson } from "./json-parser";
import {
  MODEL_ROUTES,
  getAiGatewayConfig,
  getOmniRouteConfig,
  hasOmniRouteFallbackConfig,
} from "./config";
import { AiGatewayError } from "./errors";

export class AiGatewayService implements IAiGatewayService {
  private readonly provider: AiGatewayProvider;
  private readonly fallbackProvider?: AiGatewayProvider;

  constructor(provider?: AiGatewayProvider, fallbackProvider?: AiGatewayProvider) {
    if (provider) {
      this.provider = provider;
      this.fallbackProvider = fallbackProvider;
    } else {
      const activeConfig = getAiGatewayConfig();
      this.provider = new OmniRouteProvider({ config: activeConfig });
      if (
        activeConfig.providerName &&
        activeConfig.providerName !== "omniroute" &&
        hasOmniRouteFallbackConfig()
      ) {
        this.fallbackProvider =
          fallbackProvider ?? new OmniRouteProvider({ config: getOmniRouteConfig() });
      }
    }
  }

  async generateText(request: GenerateTextRequest): Promise<AiGatewayTextResponse> {
    const messages = this.prepareMessages(request.messages, request.systemPrompt);
    const model = request.model || MODEL_ROUTES.AUTO;

    const { result, providerName } = await this.executeWithFallback({
      messages,
      model,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      responseFormat: "text",
      timeoutMs: request.timeoutMs ?? 28000,
      maxRetries: request.maxRetries ?? 1,
      promptVersion: request.promptVersion,
      signal: request.signal,
    });

    const metadata: AiResponseMetadata = {
      provider: providerName,
      model: result.model,
      requestId: result.requestId ?? null,
      promptTokens: result.promptTokens ?? null,
      completionTokens: result.completionTokens ?? null,
      totalTokens: result.totalTokens ?? null,
      estimatedCostUsd: result.estimatedCostUsd ?? null,
      durationMs: result.durationMs,
      promptVersion: request.promptVersion ?? null,
      timestamp: new Date(),
    };

    return {
      text: result.text,
      metadata,
    };
  }

  async generateStructured<T>(
    request: GenerateStructuredRequest<T>
  ): Promise<AiGatewayStructuredResponse<T>> {
    const messages = this.prepareMessages(request.messages, request.systemPrompt);
    const model = request.model || MODEL_ROUTES.AUTO;

    const { result, providerName } = await this.executeWithFallback({
      messages,
      model,
      temperature: request.temperature,
      maxTokens: request.maxTokens,
      responseFormat: "json_object",
      timeoutMs: request.timeoutMs ?? 28000,
      maxRetries: request.maxRetries ?? 1,
      promptVersion: request.promptVersion,
      signal: request.signal,
    });

    const validatedData = parseAndValidateJson(result.text, request.schema, {
      provider: providerName,
      model: result.model,
    });

    const metadata: AiResponseMetadata = {
      provider: providerName,
      model: result.model,
      requestId: result.requestId ?? null,
      promptTokens: result.promptTokens ?? null,
      completionTokens: result.completionTokens ?? null,
      totalTokens: result.totalTokens ?? null,
      estimatedCostUsd: result.estimatedCostUsd ?? null,
      durationMs: result.durationMs,
      promptVersion: request.promptVersion ?? null,
      timestamp: new Date(),
    };

    return {
      data: validatedData,
      rawText: result.text,
      metadata,
    };
  }

  private async executeWithFallback(
    params: ProviderChatParams
  ): Promise<{ result: ProviderChatResult; providerName: string }> {
    try {
      const result = await this.provider.executeChatCompletion(params);
      return { result, providerName: this.provider.name };
    } catch (err) {
      const canFallback =
        Boolean(this.fallbackProvider) &&
        !params.signal?.aborted &&
        (err instanceof AiGatewayError ? err.isTransient : true);

      if (!canFallback || !this.fallbackProvider) {
        throw err;
      }

      const fallbackResult = await this.fallbackProvider.executeChatCompletion({
        ...params,
        maxRetries: 0,
      });
      return { result: fallbackResult, providerName: this.fallbackProvider.name };
    }
  }

  private prepareMessages(messages: AiMessage[], systemPrompt?: string): AiMessage[] {
    if (!systemPrompt) {
      return messages;
    }

    const firstMsg = messages[0];
    if (firstMsg && firstMsg.role === "system") {
      // System message already provided in messages array
      return messages;
    }

    return [{ role: "system", content: systemPrompt }, ...messages];
  }
}

// Global default singleton instance for use across application services
export const aiGateway = new AiGatewayService();
export default aiGateway;
