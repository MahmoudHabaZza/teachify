import { describe, expect, it } from "vitest";
import { CHUNK_SIZE_8MB, MB } from "../constants";
import { buildChunks, computeTotalChunks, selectChunkSize } from "./chunking";

describe("adaptive chunk sizing for large videos", () => {
  it("uses 8 MB chunks for a 700 MB video instead of 350 tiny requests", () => {
    const size = 700 * MB;
    expect(selectChunkSize(size)).toBe(CHUNK_SIZE_8MB);
    expect(computeTotalChunks(size, CHUNK_SIZE_8MB)).toBe(88);

    const chunks = buildChunks("upload-1", size, CHUNK_SIZE_8MB);
    expect(chunks).toHaveLength(88);
    expect(chunks[0]?.size).toBe(CHUNK_SIZE_8MB);
    expect(chunks.at(-1)?.size).toBeLessThanOrEqual(CHUNK_SIZE_8MB);
    expect(chunks.reduce((sum, c) => sum + c.size, 0)).toBe(size);
  });

  it("keeps small files on small chunks", () => {
    expect(selectChunkSize(5 * MB)).toBe(256 * 1024);
    expect(selectChunkSize(50 * MB)).toBe(1 * MB);
  });
});
