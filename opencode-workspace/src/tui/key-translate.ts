import type { KeyEvent } from "@opentui/core"

export type KeyName =
  | "enter"
  | "esc"
  | "up"
  | "down"
  | "left"
  | "right"
  | "backspace"
  | "tab"
  | "space"
  | "delete"
  | "insert"
  | "home"
  | "end"
  | "pageup"
  | "pagedown"
  | "f1"
  | "f2"
  | "f3"
  | "f4"
  | "f5"
  | "f6"
  | "f7"
  | "f8"
  | "f9"
  | "f10"
  | "f11"
  | "f12"
  | "ctrl_c"
  | "ctrl_d"
  | "ctrl_k"
  | "ctrl_l"
  | "ctrl_u"
  | "ctrl_w"
  | "alt_f"
  | "alt_b"
  | "alt_d"
  | "alt_backspace"
  | "ctrl_a"
  | "ctrl_e"
  | "meta_f"
  | "meta_b"
  | "any"

export type KeymapEntry = {
  key: KeyName
  mods: { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean }
  callback: (e: KeyEvent) => void
}

export function normalizeKeyName(e: KeyEvent): KeyName | null {
  const { ctrl, meta, shift, option } = e

  // Check modifier-specific combos using @opentui/core KeyEvent properties
  if (ctrl && !option && !shift && !meta) {
    if (e.code === "KeyC") return "ctrl_c"
    if (e.code === "KeyD") return "ctrl_d"
    if (e.code === "KeyK") return "ctrl_k"
    if (e.code === "KeyL") return "ctrl_l"
    if (e.code === "KeyU") return "ctrl_u"
    if (e.code === "KeyW") return "ctrl_w"
    if (e.code === "KeyA") return "ctrl_a"
    if (e.code === "KeyE") return "ctrl_e"
  }

  if (option && !ctrl && !shift && !meta) {
    if (e.code === "KeyF") return "alt_f"
    if (e.code === "KeyB") return "alt_b"
    if (e.code === "KeyD") return "alt_d"
  }

  if (meta && !ctrl && !option && !shift) {
    if (e.code === "KeyF") return "meta_f"
    if (e.code === "KeyB") return "meta_b"
  }

  // Check regular keys via the KeyEvent's code property
  const keyMap: Record<string, KeyName> = {
    "Enter": "enter",
    "Escape": "esc",
    "ArrowUp": "up",
    "ArrowDown": "down",
    "ArrowLeft": "left",
    "ArrowRight": "right",
    "Backspace": "backspace",
    "Tab": "tab",
    " ": "space",
    "Delete": "delete",
    "Insert": "insert",
    "Home": "home",
    "End": "end",
    "PageUp": "pageup",
    "PageDown": "pagedown",
  }

  // Use KeyEvent's code for key identification
  const codeKey = e.code || ""
  return keyMap[codeKey] || null
}

export function isPrintableKey(code: string): boolean {
  return /^[a-zA-Z0-9]$/.test(code) || /^F\d$/.test(code)
}
