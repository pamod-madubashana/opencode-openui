import type { JSX } from "@opentui/solid"
import type { CliRenderer, KeyEvent, KeyHandler } from "@opentui/core"
import type { TerminalRecord, SignalMessage } from "../shared/types"
import { Emulator } from "./terminal/emulator"
import { normalizeKeyName } from "./key-translate"

import { TerminalsList } from "./views/terminals-list"
import { TerminalView } from "./views/terminal-view"

export type TerminalViewState = {
  id: string
  title: string
  command: string
  status: "running" | "exited"
  exitCode?: number
  emulator: Emulator
  viewport: { firstRow: number; lastRow: number; width: number }
}

export type TuiPluginOptions = {
  /** Maximum number of rows to keep in history (default 500) */
  maxHistoryRows?: number
  /** Maximum line length in characters (default 10000) */
  maxLineLength?: number
}

export function createTuiPlugin(
  options: TuiPluginOptions = {}
): ((api: any, meta: any) => Promise<void>) {
  return async (api: any, meta: any): Promise<void> => {
    const renderer: CliRenderer = api.renderer
    const keymap: any = api.keymap
    const modeApi: any = api.mode
    const eventBus: any = api.event
    const state: any = api.state

    // Initialize emulator options
    const emulatorOptions: { maxRows?: number; maxLineLength?: number } = {}
    if (options.maxHistoryRows !== undefined) emulatorOptions.maxRows = options.maxHistoryRows
    if (options.maxLineLength !== undefined) emulatorOptions.maxLineLength = options.maxLineLength

    // Store for accessing terminals and emulators
    const terminals = new Map<string, TerminalViewState>()
    const emulatorMap = new Map<string, Emulator>()

    // Define onCreateTerminal handler
    const onCreateTerminal = (id: string, title: string, command: string) => {
      // Create terminal via server - placeholder
      console.log(`Creating terminal: ${id}, ${title}, ${command}`)
    }

    // Route: workspace
    api.route.register([
      {
        name: "workspace",
        render: () => {
          return (
            <div>
              <h1>Workspace Terminals</h1>
              <TerminalsList terminals={terminals} emulatorMap={emulatorMap} onCreateTerminal={onCreateTerminal} />
              <TerminalView terminals={terminals} emulatorMap={emulatorMap} onCreateTerminal={onCreateTerminal} />
            </div>
          )
        },
      },
    ])

    // Push workspace mode so host keybindings don't interfere
    modeApi.push("opencode-workspace")

    // Set up PTY event listeners
    const handlePtyCreated = (info: any) => {
      const id = info.id
      const title = info.title || `Terminal ${id.slice(0, 8)}`
      const command = info.command || ""
      const args = info.args || []

      const emulator = new Emulator(emulatorOptions)
      emulatorMap.set(id, emulator)

      terminals.set(id, {
        id,
        title,
        command,
        status: "running",
        exitCode: undefined,
        emulator,
        viewport: { firstRow: 0, lastRow: 0, width: 0 },
      })

      // Re-render the workspace route
      state.terminals = new Map(terminals)
    }

    const handlePtyUpdated = (info: any) => {
      const id = info.id
      const terminal = terminals.get(id)
      if (!terminal) return

      terminal.status = "running"
      terminal.command = info.command || terminal.command
      terminal.title = info.title || terminal.title

      state.terminals = new Map(terminals)
    }

    const handlePtyExited = (id: string, exitCode: number) => {
      const terminal = terminals.get(id)
      if (!terminal) return

      terminal.status = "exited"
      terminal.exitCode = exitCode

      emulatorMap.delete(id)
      terminals.delete(id)

      state.terminals = new Map(terminals)
    }

    const handlePtyDeleted = (id: string) => {
      const terminal = terminals.get(id)
      if (terminal) {
        emulatorMap.delete(id)
        terminals.delete(id)
      }

      state.terminals = new Map(terminals)
    }

    const handleCommand = (command: string) => {
      // Handle workspace commands
      switch (command) {
        case "workspace.list":
          // List terminals - already displayed
          break
        case "workspace.create":
          // Create terminal via server
          break
        case "workspace.select":
          // Select terminal for display
          break
        default:
          // No-op for unknown commands
          break
      }
    }

    // Register keymap layers for terminal control
    keymap.registerLayer({
      name: "terminal-control",
      bindings: [
        {
          key: "ctrl_c",
          mods: { ctrl: true, alt: false, shift: false },
          callback: (_e: KeyEvent) => {
            // Send Ctrl+C to active terminal
            const activeId = Object.keys(terminals).find(
              (id) => terminals.get(id)?.status === "running"
            )
            if (activeId) {
              const terminal = terminals.get(activeId)
              if (terminal && terminal.emulator) {
                terminal.emulator.feed("\x03")
              }
            }
          },
        },
        {
          key: "ctrl_l",
          mods: { ctrl: true, alt: false, shift: false },
          callback: (_e: KeyEvent) => {
            // Clear screen
            const activeId: string | undefined = Object.keys(terminals).find(
              (id) => terminals.get(id)?.status === "running"
            )
            if (activeId) {
              const terminal = terminals.get(activeId)
              if (terminal?.emulator) {
                terminal.emulator.feed("\x1b[2J")
              }
            }
          },
        },
      ],
    })

    // Subscribe to PTY events from the server
    eventBus.on("pty.created", handlePtyCreated)
    eventBus.on("pty.updated", handlePtyUpdated)
    eventBus.on("pty.exited", handlePtyExited)
    eventBus.on("pty.deleted", handlePtyDeleted)
    eventBus.on("tui.command.execute", handleCommand)

    // Set up keymap for terminal focus
    // renderer.keyInput is a KeyHandler - use its on method for key events
    renderer.keyInput.on("keypress", (e: KeyEvent) => {
      const normalized = normalizeKeyName(e)
      if (normalized) {
        // Process normalized key
      }
    })
  }
}
