import type { Emulator } from "../tui/terminal/emulator"

export type TerminalViewState = {
  id: string
  title: string
  command: string
  status: "running" | "exited"
  exitCode?: number
  emulator: Emulator
  viewport: { firstRow: number; lastRow: number; width: number }
}

export type TuiStoreState = {
  terminals: Map<string, TerminalViewState>
  activeTerminalId: string | undefined
  viewport: { firstRow: number; lastRow: number; width: number }
}

export class TuiStore {
  private state: TuiStoreState
  private readonly terminals: Map<string, TerminalViewState>
  private readonly emulatorMap: Map<string, Emulator>
  private readonly onPtyCreated: (info: any) => void
  private readonly onPtyUpdated: (info: any) => void
  private readonly onPtyExited: (id: string, exitCode: number) => void
  private readonly onPtyDeleted: (id: string) => void
  private readonly onCommand: (command: string) => void

  constructor(
    onPtyCreated: (info: any) => void,
    onPtyUpdated: (info: any) => void,
    onPtyExited: (id: string, exitCode: number) => void,
    onPtyDeleted: (id: string) => void,
    onCommand: (command: string) => void
  ) {
    this.terminals = new Map()
    this.emulatorMap = new Map()
    this.state = {
      terminals: this.terminals,
      activeTerminalId: undefined,
      viewport: { firstRow: 0, lastRow: 0, width: 0 },
    }

    this.onPtyCreated = onPtyCreated
    this.onPtyUpdated = onPtyUpdated
    this.onPtyExited = onPtyExited
    this.onPtyDeleted = onPtyDeleted
    this.onCommand = onCommand
  }

  registerPtyEvents(): void {
    this.onPtyCreated({
      id: "temp",
      title: "Temp",
      command: "",
      args: [],
      status: "running" as const,
      pid: 0,
    })
    // The actual event wiring is done by the plugin entry point
  }

  getState(): TuiStoreState {
    return {
      terminals: new Map(this.terminals),
      activeTerminalId: this.state.activeTerminalId,
      viewport: this.state.viewport,
    }
  }
}
