/** What ThemeSpace uses of the AgenticDriver browser client. */
export interface ProviderInfo {
  id: string;
  name: string;
  vendor: string;
  authMode: "api-key" | "cli-session" | "none";
  models?: string[];
  outputImageModels?: string[];
  health?: { status: string; message: string };
  modelCatalog?: { source: string; models: string[]; complete: boolean };
}
export interface RunResult {
  text: string;
  output?: unknown;
  images?: { mediaType: string; data: string; bytes: number }[];
}
export class AgenticClient {
  constructor(options: {
    url: string;
    token: string;
    fetch?: typeof globalThis.fetch;
  });
  exchangeConnection(options?: {
    signal?: AbortSignal;
  }): Promise<{ token: string; expiresAt: string }>;
  providers(options?: {
    signal?: AbortSignal;
    refresh?: boolean;
  }): Promise<ProviderInfo[]>;
  run(
    request: {
      provider: string;
      model: string;
      input: string;
      instructions?: string;
      outputSchema?: Record<string, unknown>;
      outputImage?: { shape?: "square" | "landscape" | "portrait" };
      maxOutputTokens?: number;
    },
    options?: { signal?: AbortSignal },
  ): Promise<RunResult>;
}
export function connectionTarget(invitation: string): {
  url: string;
  code: string;
};
export class DriverError extends Error {
  readonly code: string;
  readonly retryable: boolean;
}
