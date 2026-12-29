import { getEnv } from "@/config/env";
import { logger } from "@/utils/logger";

const TARGET_DIMENSION = 1536;

/**
 * Generates a deterministic unit-normalized 1536-dimensional semantic vector
 * based on token hashing and n-gram frequency.
 * Used as a reliable fallback or mock embedding provider.
 */
export function generateDeterministicSemanticEmbedding(text: string, dimension = TARGET_DIMENSION): number[] {
  const vector = new Array(dimension).fill(0);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const tokens = normalized.split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    vector[0] = 1.0;
    return vector;
  }

  // 1-grams and 2-grams
  const ngrams: string[] = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) {
    ngrams.push(`${tokens[i]}_${tokens[i + 1]}`);
  }

  // Hash each n-gram into index and sign
  for (const token of ngrams) {
    let hash = 0;
    for (let i = 0; i < token.length; i++) {
      hash = (hash << 5) - hash + token.charCodeAt(i);
      hash |= 0;
    }
    const idx = Math.abs(hash) % dimension;
    const sign = hash % 2 === 0 ? 1 : -1;
    vector[idx] += sign;
  }

  // L2 unit normalization so dot product = cosine similarity
  let norm = 0;
  for (let i = 0; i < dimension; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < dimension; i++) {
      vector[i] = Number((vector[i] / norm).toFixed(6));
    }
  } else {
    vector[0] = 1.0;
  }

  return vector;
}

/**
 * Generates a vector embedding for text targeting dimension 1536.
 * Connects to configured embedding API (OpenAI or Gemini), with fallback to deterministic semantic vector.
 */
export async function generateEmbedding(text: string): Promise<number[]> {
  const env = getEnv();
  const provider = env.EMBEDDING_PROVIDER;
  const apiKey = env.EMBEDDING_API_KEY;
  const model = env.EMBEDDING_MODEL;

  if (provider === "mock" || !apiKey || apiKey.startsWith("placeholder")) {
    return generateDeterministicSemanticEmbedding(text, TARGET_DIMENSION);
  }

  try {
    if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/embeddings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: model || "text-embedding-3-small",
          input: text.slice(0, 8000),
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const rawVector: number[] = json.data?.[0]?.embedding || [];
        return normalizeToTargetDimension(rawVector, TARGET_DIMENSION);
      }
      logger.warn(`OpenAI embedding failed with status ${res.status}, falling back to semantic embedding`);
    } else if (provider === "gemini") {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${apiKey}`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          content: { parts: [{ text: text.slice(0, 8000) }] },
        }),
      });

      if (res.ok) {
        const json = await res.json();
        const rawVector: number[] = json.embedding?.values || [];
        return normalizeToTargetDimension(rawVector, TARGET_DIMENSION);
      }
      logger.warn(`Gemini embedding failed with status ${res.status}, falling back to semantic embedding`);
    }
  } catch (error) {
    logger.warn("Embedding API network error, using semantic embedding fallback", { error: String(error) });
  }

  // Fallback if API was unavailable, quota exceeded, or returned error
  return generateDeterministicSemanticEmbedding(text, TARGET_DIMENSION);
}

/**
 * Normalizes an embedding vector to exactly the target dimension (1536).
 * Pads with zeros if smaller and unit-normalizes.
 */
function normalizeToTargetDimension(vector: number[], targetDim: number): number[] {
  if (vector.length === targetDim) {
    return vector;
  }

  const result = new Array(targetDim).fill(0);
  const copyLen = Math.min(vector.length, targetDim);
  for (let i = 0; i < copyLen; i++) {
    result[i] = vector[i];
  }

  // Re-normalize to unit length
  let norm = 0;
  for (let i = 0; i < targetDim; i++) {
    norm += result[i] * result[i];
  }
  norm = Math.sqrt(norm);

  if (norm > 0) {
    for (let i = 0; i < targetDim; i++) {
      result[i] = Number((result[i] / norm).toFixed(6));
    }
  }

  return result;
}

/**
 * Computes cosine similarity between two vector arrays
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dotProduct / denom;
}
