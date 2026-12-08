import type { ServerVizEntry } from "./viz"

export type TerminalStatus = "running" | "exited"

export type TerminalOrigin = "agent" | "user"

export type TerminalRecord = {
  id: string
  sessionID?: string
  title: string
  command: string
  args: string[]
  cwd: string
  status: TerminalStatus
  exitCode?: number
  origin: TerminalOrigin
  pid?: number
  createdAt: number
  exitedAt?: number
  /** Absolute stream offset of the first byte persisted in the history file. */
  historyFrom?: number
}

/** Shape returned by opencode's /pty endpoints (v1 SDK). */
export type LivePty = {
  id: string
  title: string
  command: string
  args: string[]
  cwd: string
  status: TerminalStatus
  exitCode?: number
  pid?: number
}

export type TerminalSummary = {
  id: string
  title: string
  command: string
  status: TerminalStatus
  exitCode?: number
  sessionID?: string
  cwd: string
  createdAt: number
}

export type SignalMessage =
  | { t: "adopt"; id: string; sessionID: string; title?: string }
  | { t: "viz"; id: string; sessionID?: string; entry?: ServerVizEntry }
  | { t: "registry" }
  | { t: "release"; id: string; sessionID: string }

export type ReadResult = {
  id: string
  cursor: number
  text: string
  status: TerminalStatus
  exitCode?: number
}
