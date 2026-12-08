export type RingReadResult = {
  cursor: number
  text: string
}

/**
 * Byte-bounded FIFO of raw PTY output chunks.
 * `cursor` values are monotonic absolute byte offsets into the total stream.
 */
export class RingBuffer {
  private chunks: Uint8Array[] = []
  private bytes = 0
  private startOffset = 0
  private endOffset = 0

  constructor(private readonly limit: number) {}

  get length(): number {
    return this.endOffset - this.startOffset
  }

  get from(): number {
    return this.startOffset
  }

  get to(): number {
    return this.endOffset
  }

  push(chunk: string | Uint8Array): void {
    const bytes = typeof chunk === "string" ? new TextEncoder().encode(chunk) : chunk
    if (bytes.length === 0) return
    this.chunks.push(bytes)
    this.bytes += bytes.length
    this.endOffset += bytes.length
    this.evict()
  }

  private evict(): void {
    while (this.bytes > this.limit && this.chunks.length > 0) {
      const first = this.chunks[0]
      if (!first) break
      if (this.chunks.length === 1) {
        const excess = this.bytes - this.limit
        if (excess <= 0) break
        const next = first.subarray(excess)
        this.chunks[0] = next
        this.bytes -= excess
        this.startOffset += excess
        break
      }
      this.chunks.shift()
      this.bytes -= first.length
      this.startOffset += first.length
    }
  }

  /** Read decoded text from an absolute cursor (clamped to buffered range). */
  read(from?: number): RingReadResult {
    const requested = from ?? this.startOffset
    const start = Math.max(requested, this.startOffset)
    const end = this.endOffset
    if (start >= end) return { cursor: end, text: "" }
    const view = this.slice(start, end)
    const text = new TextDecoder("utf-8").decode(view)
    return { cursor: end, text }
  }

  /** Read up to `limit` trailing lines from the buffered stream. */
  readLines(limit: number, from?: number): RingReadResult {
    const base = this.read(from)
    if (limit <= 0 || base.text === "") return base
    const lines = base.text.split("\n")
    const kept = lines.length > limit ? lines.slice(lines.length - limit) : lines
    return { cursor: base.cursor, text: kept.join("\n") }
  }

  private slice(start: number, end: number): Uint8Array {
    const out = new Uint8Array(end - start)
    let offset = this.startOffset
    let writeAt = 0
    for (const chunk of this.chunks) {
      const chunkStart = offset
      const chunkEnd = offset + chunk.length
      offset = chunkEnd
      const from = Math.max(start, chunkStart)
      const to = Math.min(end, chunkEnd)
      if (from >= to) continue
      out.set(chunk.subarray(from - chunkStart, to - chunkStart), writeAt)
      writeAt += to - from
    }
    return out.subarray(0, writeAt)
  }

  /** Snapshot the buffered bytes (for persisting to disk). */
  snapshot(maxBytes?: number): Uint8Array {
    const cap = maxBytes ?? this.limit
    const start = Math.max(this.startOffset, this.endOffset - cap)
    if (start >= this.endOffset) return new Uint8Array(0)
    return this.slice(start, this.endOffset)
  }

  clear(): void {
    this.chunks = []
    this.bytes = 0
    this.startOffset = this.endOffset
  }
}
