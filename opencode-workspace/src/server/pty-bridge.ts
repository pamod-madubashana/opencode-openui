import { promises as fs } from "node:fs"
import { createOpencodeClient } from "@opencode-ai/sdk/v2"
import type { OpencodeClient as OpencodeClientV2 } from "@opencode-ai/sdk/v2"
import type { OpencodeClient } from "@opencode-ai/sdk"
import { LIMITS, WS_META_BYTE } from "../shared/constants"
import type { LivePty, ReadResult, SignalMessage, TerminalOrigin, TerminalRecord } from "../shared/types"
import { Registry } from "./registry"
import { RingBuffer } from "./ring-buffer"

export type BridgeOptions = {
  serverUrl: string
  directory: string
  /** In-process-capable HTTP client handed over by opencode (PluginInput.client). */
  api: OpencodeClient
  registry: Registry
  publishSignal: (signal: SignalMessage) => Promise<void>
  WebSocketImpl?: typeof WebSocket
}

type Attachment = {
  socket: WebSocket
  ring: RingBuffer
  closed: boolean
  reconnecting: boolean
}

const decoder = new TextDecoder("utf-8")

function stripSlash(url: string): string {
  return url.replace(/\/+$/, "")
}

function wsUrlFor(httpBase: string, id: string, cursor: number, ticket?: string): string {
  const wsBase = stripSlash(httpBase).replace(/^http/, "ws")
  const query = ticket ? `cursor=${cursor}&ticket=${encodeURIComponent(ticket)}` : `cursor=${cursor}`
  return `${wsBase}/api/pty/${encodeURIComponent(id)}/connect?${query}`
}

function toBytes(data: unknown): Uint8Array | undefined {
  if (typeof data === "string") return new TextEncoder().encode(data)
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return undefined
}

export class PtyBridge {
  /** v2 client used only for the WS connect ticket (requires a reachable server). */
  private readonly ticketClient: OpencodeClientV2
  private readonly attachments = new Map<string, Attachment>()
  private readonly wsImpl: typeof WebSocket
  private disposed = false

  constructor(private readonly options: BridgeOptions) {
    this.ticketClient = createOpencodeClient({
      baseUrl: stripSlash(options.serverUrl),
      directory: options.directory,
    })
    this.wsImpl = options.WebSocketImpl ?? globalThis.WebSocket
  }

  private get api() {
    return this.options.api
  }

  private get query() {
    return { query: { directory: this.options.directory } }
  }

  /** Adopt any pre-existing PTYs and attach to every running one. */
  async start(): Promise<void> {
    const listed = await this.listLive()
    const liveIds = new Set(listed.map((pty) => pty.id))

    for (const record of this.options.registry.list()) {
      if (record.status === "running" && !liveIds.has(record.id)) {
        this.options.registry.markExited(record.id)
      }
    }

    for (const pty of listed) {
      this.upsertFromLive(pty)
      if (pty.status === "running") await this.ensureAttached(pty.id)
    }
  }

  async listLive(): Promise<LivePty[]> {
    try {
      const res = await this.api.pty.list(this.query)
      if (res.error) return []
      return Array.isArray(res.data) ? res.data : []
    } catch {
      return []
    }
  }

  private upsertFromLive(pty: LivePty, origin?: TerminalOrigin): void {
    const existing = this.options.registry.get(pty.id)
    const record: TerminalRecord = {
      id: pty.id,
      sessionID: existing?.sessionID,
      title: pty.title || existing?.title || pty.command,
      command: pty.command || existing?.command || "",
      args: pty.args ?? existing?.args ?? [],
      cwd: pty.cwd || existing?.cwd || this.options.directory,
      status: pty.status,
      exitCode: pty.exitCode ?? existing?.exitCode,
      origin: existing?.origin ?? origin ?? "user",
      pid: pty.pid ?? existing?.pid,
      createdAt: existing?.createdAt ?? Date.now(),
      exitedAt: pty.status === "exited" ? (existing?.exitedAt ?? Date.now()) : undefined,
      historyFrom: existing?.historyFrom,
    }
    this.options.registry.upsert(record)
  }

  async create(input: {
    command?: string
    args?: string[]
    cwd?: string
    title?: string
    sessionID: string
  }): Promise<LivePty> {
    const res = await this.api.pty.create({
      body: { command: input.command, args: input.args, cwd: input.cwd, title: input.title },
      ...this.query,
    })
    if (res.error || !res.data) {
      const message =
        res.error && typeof res.error === "object" && "message" in res.error
          ? String((res.error as { message: unknown }).message)
          : "failed to create pty"
      throw new Error(message)
    }
    const pty = res.data
    const record: TerminalRecord = {
      id: pty.id,
      sessionID: input.sessionID,
      title: pty.title || input.title || pty.command,
      command: pty.command,
      args: pty.args,
      cwd: pty.cwd,
      status: pty.status,
      origin: "agent",
      pid: pty.pid,
      createdAt: Date.now(),
    }
    this.options.registry.upsert(record)
    await this.ensureAttached(pty.id)
    await this.options.publishSignal({
      t: "adopt",
      id: pty.id,
      sessionID: input.sessionID,
      title: record.title,
    })
    return pty
  }

  async ensureAttached(id: string): Promise<void> {
    if (this.disposed) return
    const existing = this.attachments.get(id)
    if (existing && !existing.closed) return
    await this.open(id)
  }

  private async open(id: string, ticket?: string, attempts = 0): Promise<void> {
    if (this.disposed) return
    const ring = this.attachments.get(id)?.ring ?? new RingBuffer(LIMITS.ringBytes)
    const socket = new this.wsImpl(wsUrlFor(this.options.serverUrl, id, 0, ticket))
    const attachment: Attachment = { socket, ring, closed: false, reconnecting: false }
    this.attachments.set(id, attachment)

    socket.onopen = () => {
      attachment.closed = false
    }
    socket.onmessage = (event: MessageEvent) => {
      const data = event.data as unknown
      if (typeof data === "string") {
        ring.push(data)
        return
      }
      const bytes = toBytes(data)
      if (!bytes || bytes.length === 0) return
      if (bytes[0] === WS_META_BYTE) {
        try {
          JSON.parse(decoder.decode(bytes.subarray(1)))
        } catch {
          // ignore malformed control frames
        }
        return
      }
      ring.push(bytes)
    }
    socket.onerror = () => {
      // close handler decides whether to retry
    }
    socket.onclose = (event: CloseEvent) => {
      attachment.closed = true
      if (this.disposed) return
      const code = event.code
      if (!ticket && (code === 4403 || code === 4001 || code === 1008) && attempts === 0) {
        void this.retryWithTicket(id)
        return
      }
      // 4404 = session missing or exited; leave closed (history already captured on exit).
      void code
    }
  }

  private async retryWithTicket(id: string): Promise<void> {
    const attachment = this.attachments.get(id)
    if (!attachment || attachment.reconnecting) return
    attachment.reconnecting = true
    try {
      const res = await this.ticketClient.pty.connectToken(
        { ptyID: id },
        { headers: { "x-opencode-ticket": "1" } },
      )
      const ticket = res.data && typeof res.data === "object" && "ticket" in res.data ? res.data.ticket : undefined
      if (typeof ticket === "string") await this.open(id, ticket, 1)
    } catch {
      // give up; terminal stays readable from the local ring only
    }
  }

  onCreated(pty: LivePty): void {
    this.upsertFromLive(pty, "user")
    if (pty.status === "running") void this.ensureAttached(pty.id)
  }

  onUpdated(pty: LivePty): void {
    const record = this.options.registry.get(pty.id)
    if (!record) {
      this.upsertFromLive(pty)
      return
    }
    if (pty.title && pty.title !== record.title) record.title = pty.title
    if (pty.status === "exited" && record.status === "running") {
      record.status = "exited"
      record.exitCode = pty.exitCode ?? record.exitCode
      record.exitedAt = Date.now()
    }
    this.options.registry.upsert(record)
  }

  onExited(id: string, exitCode?: number): void {
    this.options.registry.markExited(id, exitCode)
    void this.persistHistory(id)
    const attachment = this.attachments.get(id)
    if (attachment) {
      attachment.closed = true
      try {
        attachment.socket.close()
      } catch {
        // already closed
      }
      this.attachments.delete(id)
    }
  }

  onDeleted(id: string): void {
    const attachment = this.attachments.get(id)
    if (attachment) {
      attachment.closed = true
      try {
        attachment.socket.close()
      } catch {
        // already closed
      }
      this.attachments.delete(id)
    }
    this.options.registry.remove(id)
    void fs.rm(this.options.registry.historyFile(id), { force: true })
  }

  private async persistHistory(id: string): Promise<void> {
    const attachment = this.attachments.get(id)
    const ring = attachment?.ring
    if (!ring || ring.length === 0) return
    try {
      const snapshot = ring.snapshot(LIMITS.historyFileBytes)
      if (snapshot.length === 0) return
      await fs.mkdir(this.options.registry.historyDir(), { recursive: true })
      await fs.writeFile(this.options.registry.historyFile(id), snapshot)
      const record = this.options.registry.get(id)
      if (record) {
        record.historyFrom = ring.to - snapshot.length
        this.options.registry.upsert(record)
      }
    } catch {
      // history persistence is best-effort
    }
  }

  sendInput(id: string, data: string): boolean {
    const attachment = this.attachments.get(id)
    if (!attachment || attachment.closed || attachment.socket.readyState !== 1) return false
    attachment.socket.send(data)
    return true
  }

  async read(id: string, from?: number, lineLimit?: number): Promise<ReadResult> {
    const record = this.options.registry.get(id)
    const status = record?.status ?? "exited"
    const attachment = this.attachments.get(id)
    const ring = attachment?.ring

    if (ring && (from === undefined || from >= ring.from)) {
      const result = lineLimit ? ring.readLines(lineLimit, from) : ring.read(from)
      return {
        id,
        cursor: result.cursor,
        text: result.text,
        status,
        exitCode: record?.exitCode,
      }
    }

    const fileResult = await this.readHistoryFile(id, from, lineLimit)
    if (fileResult) {
      return { id, status, exitCode: record?.exitCode, ...fileResult }
    }

    if (ring) {
      const result = lineLimit ? ring.readLines(lineLimit) : ring.read()
      return { id, cursor: result.cursor, text: result.text, status, exitCode: record?.exitCode }
    }

    return { id, cursor: from ?? 0, text: "", status, exitCode: record?.exitCode }
  }

  private async readHistoryFile(
    id: string,
    from: number | undefined,
    lineLimit: number | undefined,
  ): Promise<{ cursor: number; text: string } | undefined> {
    const record = this.options.registry.get(id)
    let bytes: Buffer
    try {
      bytes = await fs.readFile(this.options.registry.historyFile(id))
    } catch {
      return undefined
    }
    const historyFrom = record?.historyFrom ?? 0
    const fileEnd = historyFrom + bytes.length
    const start = Math.max(from ?? historyFrom, historyFrom)
    if (start >= fileEnd) return { cursor: fileEnd, text: "" }
    const slice = bytes.subarray(start - historyFrom)
    let text = slice.toString("utf8")
    if (lineLimit && lineLimit > 0) {
      const lines = text.split("\n")
      const kept = lines.length > lineLimit ? lines.slice(lines.length - lineLimit) : lines
      text = kept.join("\n")
    }
    return { cursor: fileEnd, text }
  }

  async stop(id: string): Promise<void> {
    try {
      await this.api.pty.remove({ path: { id }, ...this.query })
    } catch {
      // already gone
    }
    this.onDeleted(id)
  }

  async resize(id: string, cols: number, rows: number): Promise<void> {
    try {
      await this.api.pty.update({ path: { id }, body: { size: { rows, cols } }, ...this.query })
    } catch {
      // best-effort
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true
    const pending: Promise<void>[] = []
    for (const [id, attachment] of this.attachments) {
      try {
        attachment.socket.close()
      } catch {
        // ignore
      }
      pending.push(this.persistHistory(id))
    }
    await Promise.allSettled(pending)
    await this.options.registry.flush()
    this.attachments.clear()
  }
}
