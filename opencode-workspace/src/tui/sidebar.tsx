import type { JSX } from "@opentui/solid"
import type { ElementNode } from "@openuidev/lang-core"
import { createSignal, For, Show } from "solid-js"
import { rgbToHex } from "@opentui/core"
import type { ServerVizEntry } from "../shared/viz"
import { vizToMarkdown } from "../shared/viz-markdown"
import type { ThemeColors } from "../openui/layout"
import { RenderOpenUI } from "../openui/renderer"

type SidebarState = {
  sessionID?: string
  entry: ServerVizEntry
}

const [sidebarViz, setSidebarVizState] = createSignal<SidebarState | null>(null)

export function setSidebarViz(entry: ServerVizEntry, sessionID?: string): void {
  setSidebarVizState({ entry, sessionID })
}

export function clearSidebarViz(): void {
  setSidebarVizState(null)
}

function themeColors(api: any): ThemeColors {
  const t = api?.theme?.current
  const hex = (c: unknown): string => {
    try {
      if (c && typeof c === "object" && "r" in (c as object)) {
        return rgbToHex(c as Parameters<typeof rgbToHex>[0])
      }
    } catch {}
    return "#cccccc"
  }
  return {
    fg: hex(t?.text),
    muted: hex(t?.textMuted),
    accent: hex(t?.accent),
    green: hex(t?.success),
    yellow: hex(t?.warning),
    red: hex(t?.error),
    blue: hex(t?.info),
    bg: hex(t?.background),
    border: hex(t?.border),
  }
}


function SidebarBody(props: { api: any }): JSX.Element | null {
  const theme = () => themeColors(props.api)
  return (
    <Show when={sidebarViz()}>
      {(state) => (
        <scrollbox style={{ flexDirection: "column", gap: 1, padding: 1 }}>
          <Show when={state().entry.title}>
            <text style={{ fg: theme().accent }}>{state().entry.title}</text>
          </Show>
          <Show
            when={state().entry.kind === "openui"}
            fallback={
              <box style={{ flexDirection: "column", gap: 0 }}>
                <For each={vizToMarkdown(state().entry).split("\n")}>
                  {(line) => (
                    <text style={{ fg: theme().fg }}>{line || " "}</text>
                  )}
                </For>
              </box>
            }
          >
            <RenderOpenUI
              root={(state().entry.data as { root?: ElementNode }).root ?? null}
              theme={theme()}
            />
          </Show>
        </scrollbox>
      )}
    </Show>
  )
}

function SidebarTitle(props: { api: any; title?: string; session_id?: string }): JSX.Element | null {
  const state = sidebarViz()
  if (!state) return null
  const label = state.entry.title || props.title
  if (!label) return null
  return (
    <box style={{ flexDirection: "row", gap: 1, padding: 1 }}>
      <text style={{ fg: themeColors(props.api).accent }}>{label}</text>
    </box>
  )
}

function SidebarFooter(props: { api: any; session_id?: string }): JSX.Element | null {
  const state = sidebarViz()
  if (!state) return null
  const kind = state.entry.kind
  const id = state.entry.id
  return (
    <box style={{ flexDirection: "row", gap: 2, padding: 1 }}>
      <text style={{ fg: themeColors(props.api).muted }}>{kind}</text>
      <Show when={id}>
        <text style={{ fg: themeColors(props.api).muted }}>{id.slice(0, 18)}</text>
      </Show>
    </box>
  )
}

export function registerSidebarSlots(api: any): void {
  try {
    api.slots.register({
      order: 150,
      slots: {
        sidebar_title(_ctx: unknown, props: { session_id?: string; title?: string }) {
          return <SidebarTitle api={api} title={props.title} session_id={props.session_id} />
        },
        sidebar_content(_ctx: unknown, props: { session_id?: string }) {
          void props.session_id
          return <SidebarBody api={api} />
        },
        sidebar_footer(_ctx: unknown, props: { session_id?: string }) {
          return <SidebarFooter api={api} session_id={props.session_id} />
        },
      },
    })
  } catch {}
}

export function ensureSidebarOpen(api: any): void {
  try {
    const opened = api.kv?.get?.("sidebar.opened", false)
    if (!opened) {
      api.keymap?.dispatchCommand?.("sidebar.toggle")
    }
  } catch {}
}

