export const PLUGIN_ID = "opencode-workspace"

export const ROUTE_WORKSPACE = "workspace"

export const MODE_WORKSPACE = "opencode-workspace"

export const COMMAND = {
  toggle: "workspace.toggle",
  leave: "workspace.leave",
  tabPrev: "workspace.tab_prev",
  tabNext: "workspace.tab_next",
  scrollUp: "workspace.scroll_up",
  scrollDown: "workspace.scroll_down",
  newTerminal: "workspace.new",
  killTerminal: "workspace.kill",
} as const

export const TOOL = {
  list: "workspace_list",
  create: "workspace_create",
  read: "workspace_read",
  write: "workspace_write",
  stop: "workspace_stop",
  show: "workspace_show",
} as const

/** Prefix for server -> TUI signals carried over tui.command.execute events. */
export const SIGNAL_PREFIX = "workspace.signal:"

/** Tool result metadata key holding a visualization payload. */
export const VIZ_METADATA_KEY = "visualization"

export const LIMITS = {
  ringBytes: 512 * 1024,
  historyFileBytes: 200 * 1024,
  maxTerminals: 16,
  defaultCols: 80,
  defaultRows: 24,
  scrollbackLines: 5000,
  readMaxLines: 500,
  registrySaveDelayMs: 500,
} as const

export const STATE_DIR = ".opencode/workspace"
export const REGISTRY_FILE = "registry.json"
export const HISTORY_DIR = "history"
export const STATE_GITIGNORE = "*"

export const WS_META_BYTE = 0x00
