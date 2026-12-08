export type PtySocketOptions = {
  ticket?: string
  cursor?: number
  onData?: (data: string) => void
  onExit?: (exitCode: number | undefined) => void
  onError?: (error: Error) => void
}

export class PtySocket {
  private ws: WebSocket | null = null
  private readonly id: string
  private readonly ticket?: string
  private readonly cursor: number
  private resolveConnect: ((success: boolean) => void) | null = null
  private connected = false
  private readonly onExitCb: ((exitCode: number | undefined) => void) | undefined
  private readonly onErrorCb: ((error: Error) => void) | undefined
  private readonly onDataCb: ((data: string) => void) | undefined

  constructor(id: string, options: PtySocketOptions = {}) {
    this.id = id
    this.ticket = options.ticket
    this.cursor = options.cursor ?? 0
    this.onExitCb = options.onExit
    this.onErrorCb = options.onError
    this.onDataCb = options.onData
  }

  connect(serverUrl: string): Promise<boolean> {
    return new Promise((resolve) => {
      this.resolveConnect = resolve
      const wsBase = serverUrl.replace(/^http/, "ws")
      const query = this.ticket ? `cursor=${this.cursor}&ticket=${this.ticket}` : `cursor=${this.cursor}`
      const wsUrl = `${wsBase}/api/pty/${encodeURIComponent(this.id)}/connect?${query}`

      this.ws = new WebSocket(wsUrl)

      this.ws.onopen = () => {
        this.connected = true
        if (this.resolveConnect) {
          this.resolveConnect(true)
          this.resolveConnect = null
        }
      }

      this.ws.onmessage = (event: MessageEvent) => {
        const data = event.data
        if (typeof data === "string") {
          this.onDataCb?.(data)
        } else if (event.data instanceof ArrayBuffer) {
          const buffer = event.data
          if (buffer.byteLength > 0 && new Uint8Array(buffer)[0] === 0) {
            // control frame: 0x00 + JSON {cursor}
            try {
              const json = JSON.parse(
                new TextDecoder().decode(
                  buffer.slice(1)
                )
              )
              this.onDataCb?.(`[cursor:${json.cursor}]`)
            } catch {
              // ignore malformed control frames
            }
          } else {
            // regular binary data - decode as UTF-8
            const text = new TextDecoder().decode(buffer)
            this.onDataCb?.(text)
          }
        }
      }

      this.ws.onerror = (event: Event) => {
        const err = new Error("WebSocket error") as Error
        this.connected = false
        this.onErrorCb?.(err)
        if (this.resolveConnect) {
          this.resolveConnect(false)
          this.resolveConnect = null
        }
      }

      this.ws.onclose = (event: CloseEvent) => {
        this.connected = false
        if (event.code === 4404) {
          // session exited or removed - not an error per se
          this.onExitCb?.(undefined)
        } else if (event.code !== 1000 && event.code !== undefined) {
          this.onErrorCb?.(new Error(`PTY WS closed with code ${event.code}`))
        }
        if (this.resolveConnect) {
          this.resolveConnect(false)
          this.resolveConnect = null
        }
      }
    })
  }

  send(data: string): boolean {
    if (!this.ws || this.ws.readyState !== 1) return false
    this.ws.send(data)
    return true
  }

  close(): void {
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
  }

  isConnected(): boolean {
    return this.connected && this.ws?.readyState === 1
  }
}
