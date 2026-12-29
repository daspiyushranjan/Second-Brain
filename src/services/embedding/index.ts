import { getEnv } from "@/config/env";
import { logger } from "@/utils/logger";

export interface EmbeddingResponse {
  embedding: number[];
  dimensions: number;
  provider: string;
  model: string;
}

export interface EmbeddingService {
  generateEmbedding(text: string): Promise<EmbeddingResponse>;
  generateEmbeddings(texts: string[]): Promise<EmbeddingResponse[]>;
}

/**
 * Service for generating vector embeddings dynamically based on environment configuration.
 * Plugs directly into Supabase pgvector column for Knowledge Agent semantic search.
 */
export class ConfigurableEmbeddingService implements EmbeddingService {
  private provider: string;
  private model: string;
  private apiKey: string;
  private dimension: number;

  constructor() {
    const env = getEnv();
    this.provider = env.EMBEDDING_PROVIDER;
    this.model = env.EMBEDDING_MODEL;
    this.apiKey = env.EMBEDDING_API_KEY;
    this.dimension = env.EMBEDDING_DIMENSION;
  }

  async generateEmbedding(text: string): Promise<EmbeddingResponse> {
    logger.info(`Generating embedding via provider: ${this.provider}, model: ${this.model}`, {
      textLength: text.length,
      targetDimension: this.dimension,
    });

    // In Loop 1: Return zero-vector scaffold of configured dimension.
    // Real embedding API calls wired in later loops.
    const dummyVector = new Array(this.dimension).fill(0);

    return {
      embedding: dummyVector,
      dimensions: this.dimension,
      provider: this.provider,
      model: this.model,
    };
  }

  async generateEmbeddings(texts: string[]): Promise<EmbeddingResponse[]> {
    return Promise.all(texts.map((t) => this.generateEmbedding(t)));
  }
}

export const embeddingService = new ConfigurableEmbeddingService();
