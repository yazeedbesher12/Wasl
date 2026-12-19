import { BadGatewayException, HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface AiUsage { inputTokens: number; outputTokens: number }

/** Talks to the internal AI service (apps/ai). Replaced by a stub in tests. */
export abstract class AiClient {
  abstract readonly enabled: boolean;
  abstract post<T extends { usage: AiUsage }>(path: string, body: unknown): Promise<T>;
}

@Injectable()
export class HttpAiClient extends AiClient {
  private readonly log = new Logger('AiClient');
  private readonly url: string;
  private readonly key: string;
  constructor(config: ConfigService) {
    super();
    this.url = config.get<string>('WASL_AI_URL') ?? '';
    this.key = config.get<string>('WASL_AI_SERVICE_KEY') ?? '';
  }
  get enabled() { return Boolean(this.url && this.key); }

  async post<T extends { usage: AiUsage }>(path: string, body: unknown): Promise<T> {
    if (!this.enabled) throw new ServiceUnavailableException('The AI assistant is not configured');
    let res: Response;
    try {
      res = await fetch(this.url + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-wasl-service-key': this.key },
        body: JSON.stringify(body),
        // Shorter than the web proxy's 120 s, so the caller gets this API's error rather than a cut connection.
        signal: AbortSignal.timeout(110_000),
      });
    } catch (error) {
      this.log.warn(`AI service unreachable: ${(error as Error).name}`);
      throw new BadGatewayException('The AI assistant is unavailable right now');
    }
    if (res.ok) return await res.json() as T;
    // Bodies from the service are never forwarded or logged: only the status is mapped.
    if (res.status === 422) throw new UnprocessableEntityException('The AI assistant could not help with this request');
    if (res.status === 429) throw new HttpException('The AI assistant is busy; try again shortly', HttpStatus.TOO_MANY_REQUESTS);
    if (res.status === 401 || res.status === 503) {
      this.log.error(`AI service rejected the configuration (${res.status})`);
      throw new ServiceUnavailableException('The AI assistant is not configured');
    }
    this.log.warn(`AI service failed with ${res.status}`);
    throw new BadGatewayException('The AI assistant is unavailable right now');
  }
}
