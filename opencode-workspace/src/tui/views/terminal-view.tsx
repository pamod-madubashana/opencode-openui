import type { JSX } from "@opentui/solid"
import type { CliRenderer, KeyEvent } from "@opentui/core"
import type { TerminalViewState } from "../store"
import { Emulator } from "../terminal/emulator"

export type TerminalViewProps = {
  terminals: Map<string, TerminalViewState>
  emulatorMap: Map<string, Emulator>
  onCreateTerminal: (id: string, title: string, command: string) => void
}

export function TerminalView({ terminals, emulatorMap, onCreateTerminal }: TerminalViewProps): JSX.Element {
  // Find the first running terminal
  let activeTerminal: TerminalViewState | undefined
  for (const terminal of terminals.values()) {
    if (terminal.status === "running") {
      activeTerminal = terminal
      break
    }
  }

  if (!activeTerminal) {
    return (
      <div>
        <h2>Terminal</h2>
        <p>No running terminals</p>
      </div>
    )
  }

  const emulator = emulatorMap.get(activeTerminal.id) || new Emulator()

  return (
    <div>
      <h2>{activeTerminal.title}</h2>
      <div class="terminal-emulator">
        <pre>{emulator.getCurrentLine()}</pre>
      </div>
      <div class="terminal-controls">
        <button onClick={() => onCreateTerminal(activeTerminal.id, activeTerminal.title, activeTerminal.command)}>
          Settings
        </button>
      </div>
    </div>
  )
}
