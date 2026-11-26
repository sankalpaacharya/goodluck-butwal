import type { ReadableStream as WorkerReadableStream } from "@cloudflare/workers-types";

/** Resolve a single HTTP byte range against the stored object's size. */
export function byteRange(header: string, size: number): { offset: number; length: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size === 0) return null;
  const first = match[1] ? Number(match[1]) : undefined;
  const last = match[2] ? Number(match[2]) : undefined;
  if ((first !== undefined && !Number.isSafeInteger(first)) || (last !== undefined && !Number.isSafeInteger(last))) return null;
  if (first === undefined) {
    if (!last) return null;
    const length = Math.min(last, size);
    return { offset: size - length, length };
  }
  if (first >= size || (last !== undefined && last < first)) return null;
  const end = Math.min(last ?? size - 1, size - 1);
  return { offset: first, length: end - first + 1 };
}

/** Keep backpressure and cancellation across the Workers/DOM type boundary. */
export function responseBody(body: WorkerReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const result = await reader.read();
        if (result.done) {
          controller.close();
          reader.releaseLock();
        } else controller.enqueue(result.value);
      } catch (error) {
        controller.error(error);
        reader.releaseLock();
      }
    },
    async cancel(reason) {
      try { await reader.cancel(reason); } finally { reader.releaseLock(); }
    },
  });
}

export function imageFormat(accept: string, explicit: string | null, sourceMime: string) {
  if (explicit === "avif" || accept.includes("image/avif")) return "image/avif";
  if (accept.includes("image/webp")) return "image/webp";
  return sourceMime === "image/jpeg" ? "image/jpeg" : "image/png";
}
