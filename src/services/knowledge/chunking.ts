export interface TextChunk {
  content: string;
  chunkIndex: number;
  tokenCount: number;
}

export interface ChunkingOptions {
  chunkSize?: number;
  overlap?: number;
}

/**
 * Splits raw document text into overlapping chunks suitable for embedding and retrieval.
 */
export function chunkText(
  text: string,
  options: ChunkingOptions = {}
): TextChunk[] {
  const chunkSize = options.chunkSize || 600;
  const overlap = options.overlap || 100;

  const trimmed = text.trim();
  if (!trimmed) return [];

  // If text is shorter than chunkSize, return single chunk
  if (trimmed.length <= chunkSize) {
    return [
      {
        content: trimmed,
        chunkIndex: 0,
        tokenCount: Math.ceil(trimmed.length / 4),
      },
    ];
  }

  const chunks: TextChunk[] = [];
  let startIndex = 0;
  let chunkIndex = 0;

  while (startIndex < trimmed.length) {
    let endIndex = startIndex + chunkSize;

    // Try to break at a sentence or newline boundary if possible
    if (endIndex < trimmed.length) {
      const naturalBreak = trimmed.lastIndexOf("\n", endIndex);
      const sentenceBreak = trimmed.lastIndexOf(". ", endIndex);
      const breakPoint = Math.max(naturalBreak, sentenceBreak);

      if (breakPoint > startIndex + chunkSize * 0.6) {
        endIndex = breakPoint + (naturalBreak === breakPoint ? 1 : 2);
      }
    } else {
      endIndex = trimmed.length;
    }

    const chunkContent = trimmed.slice(startIndex, endIndex).trim();
    if (chunkContent.length > 0) {
      chunks.push({
        content: chunkContent,
        chunkIndex,
        tokenCount: Math.ceil(chunkContent.length / 4),
      });
      chunkIndex++;
    }

    startIndex = endIndex - overlap;
    if (startIndex >= trimmed.length || endIndex === trimmed.length) {
      break;
    }
  }

  return chunks;
}
