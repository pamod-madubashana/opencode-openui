import { promises as fs } from "node:fs"
import path from "node:path"
import { HISTORY_DIR, LIMITS, REGISTRY_FILE, STATE_DIR, STATE_GITIGNORE } from "../shared/constants"
import type { TerminalRecord } from "../shared/types"
import type { ServerVizEntry } from "../shared/viz"

type PersistedState = {
  version: 1
  terminals: TerminalRecord[]
  visualizations: ServerVizEntry[]
}

const MAX_PERSISTED_VIZ = 50

function safeId(id: string): string {
  return id.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120)
}

export class Registry {
  private readonly terminals = new Map<string, TerminalRecord>()
  private readonly visualizations = new Map<string, ServerVizEntry>()
  private saveTimer: ReturnType<typeof setTimeout> | undefined
  private writeChain: Promise<void> = Promise.resolve()
  private dirty = false

  constructor(readonly stateDir: string) {}

  static stateDirFor(directory: string): string {
    return path.join(directory, STATE_DIR)
  }

  historyDir(): string {
    return path.join(this.stateDir, HISTORY_DIR)
  }

  historyFile(id: string): string {
    return path.join(this.historyDir(), `${safeId(id)}.log`)
  }

  async load(): Promise<void> {
    await fs.mkdir(this.historyDir(), { recursive: true })
    const gitignore = path.join(this.stateDir, ".gitignore")
    try {
      await fs.writeFile(gitignore, `${STATE_GITIGNORE}\n`, { flag: "wx" })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
    }

    let raw: string
    try {
      raw = await fs.readFile(path.join(this.stateDir, REGISTRY_FILE), "utf8")
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return
      throw error
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return
    }
    if (!parsed || typeof parsed !== "object") return
    const state = parsed as Partial<PersistedState>
    const now = Date.now()

    for (const item of Array.isArray(state.terminals) ? state.terminals : []) {
      if (!item || typeof item !== "object" || typeof item.id !== "string") continue
      // PTYs do not survive a server restart; reconcile anything still marked running.
      if (item.status === "running") {
        item.status = "exited"
        item.exitedAt = now
      }
      this.terminals.set(item.id, item)
    }

    const viz = Array.isArray(state.visualizations) ? state.visualizations : []
    for (const item of viz.slice(-MAX_PERSISTED_VIZ)) {
      if (!item || typeof item !== "object" || typeof item.id !== "string") continue
      this.visualizations.set(item.id, item)
    }
  }

  upsert(record: TerminalRecord): void {
    this.terminals.set(record.id, record)
    this.scheduleSave()
  }

  get(id: string): TerminalRecord | undefined {
    return this.terminals.get(id)
  }

  list(): TerminalRecord[] {
    return [...this.terminals.values()].sort((a, b) => b.createdAt - a.createdAt)
  }

  remove(id: string): boolean {
    const ok = this.terminals.delete(id)
    if (ok) this.scheduleSave()
    return ok
  }

  setSession(id: string, sessionID: string): void {
    const record = this.terminals.get(id)
    if (!record || record.sessionID === sessionID) return
    record.sessionID = sessionID
    this.scheduleSave()
  }

  markExited(id: string, exitCode?: number): void {
    const record = this.terminals.get(id)
    if (!record || record.status === "exited") return
    record.status = "exited"
    if (exitCode !== undefined) record.exitCode = exitCode
    record.exitedAt = Date.now()
    this.scheduleSave()
  }

  runningCount(): number {
    let n = 0
    for (const record of this.terminals.values()) if (record.status === "running") n++
    return n
  }

  setViz(entry: ServerVizEntry): void {
    this.visualizations.set(entry.id, entry)
    if (this.visualizations.size > MAX_PERSISTED_VIZ) {
      const sorted = [...this.visualizations.values()].sort((a, b) => a.time - b.time)
      const drop = sorted.slice(0, this.visualizations.size - MAX_PERSISTED_VIZ)
      for (const item of drop) this.visualizations.delete(item.id)
    }
    this.scheduleSave()
  }

  getViz(id: string): ServerVizEntry | undefined {
    return this.visualizations.get(id)
  }

  listViz(): ServerVizEntry[] {
    return [...this.visualizations.values()].sort((a, b) => b.time - a.time)
  }

  scheduleSave(): void {
    this.dirty = true
    if (this.saveTimer) return
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined
      void this.enqueueWrite()
    }, LIMITS.registrySaveDelayMs)
    this.saveTimer.unref?.()
  }

  private enqueueWrite(): Promise<void> {
    this.writeChain = this.writeChain.then(() => this.write())
    return this.writeChain
  }

  private async write(): Promise<void> {
    if (!this.dirty) return
    this.dirty = false
    const state: PersistedState = {
      version: 1,
      terminals: this.list(),
      visualizations: this.listViz().slice(0, MAX_PERSISTED_VIZ),
    }
    const target = path.join(this.stateDir, REGISTRY_FILE)
    const tmp = `${target}.tmp`
    await fs.mkdir(this.stateDir, { recursive: true })
    await fs.writeFile(tmp, `${JSON.stringify(state, null, 2)}\n`, "utf8")
    await fs.rename(tmp, target)
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = undefined
    }
    this.dirty = true
    await this.enqueueWrite()
  }
}
