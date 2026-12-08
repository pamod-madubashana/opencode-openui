import type { JSX } from "@opentui/solid"
import type { CliRenderer, KeyEvent } from "@opentui/core"
import type { TerminalViewState } from "../store"
import { Emulator } from "../terminal/emulator"

export type TerminalsListProps = {
  terminals: Map<string, TerminalViewState>
  emulatorMap: Map<string, Emulator>
  onCreateTerminal: (id: string, title: string, command: string) => void
}

export function TerminalsList({ terminals, emulatorMap, onCreateTerminal }: TerminalsListProps): JSX.Element {
  const terminalEntries = [...terminals.entries()]

  return (
    <div>
      <h2>Terminals</h2>
      <ul>
        {terminalEntries.map(([id, terminal]) => (
          <li key={id} class="terminal-item">
            <span>{terminal.title}</span>
            <span>{terminal.command}</span>
            <span>{terminal.status}</span>
            <button
              onClick={() => onCreateTerminal(id, terminal.title, terminal.command)}
            >
              View
            </button>
          </li>
        ))}
      </ul>
      {terminalEntries.length === 0 && (
        <p>No terminals active</p>
      )}
    </div>
  )
}
