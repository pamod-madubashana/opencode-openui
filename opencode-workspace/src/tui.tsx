import type { ServerVizEntry } from "./shared/viz"
import { SIGNAL_PREFIX, VIZ_METADATA_KEY } from "./shared/constants"
import { isVizKind, vizToMarkdown } from "./shared/viz-markdown"
import { ensureSidebarOpen, registerSidebarSlots, setSidebarViz } from "./tui/sidebar"

const PLUGIN_ID = "opencode-workspace"

export async function tui(api: any, _meta: any) {
  const probe = (msg: string) => {
    void (async () => {
      try {
        const fs = await import("node:fs/promises")
        const dir = api.state?.path?.directory
        if (!dir) return
        const stateDir = `${dir}/.opencode/workspace`
        await fs.mkdir(stateDir, { recursive: true })
        await fs.appendFile(`${stateDir}/tui-probe.log`, `${new Date().toISOString()} ${msg}\n`)
      } catch {}
    })()
  }

  probe("init:start")

  registerSidebarSlots(api)
  probe("init:sidebar")

  const showInline = async (part: any, entry: ServerVizEntry) => {
    const sessionID = part.sessionID
    const messageID = part.messageID
    const partID = part.id
    const markdown = vizToMarkdown(entry)
    try {
      await api.client.part.update({
        sessionID,
        messageID,
        partID,
        part: {
          id: partID,
          sessionID,
          messageID,
          type: "text",
          text: markdown,
          metadata: { [VIZ_METADATA_KEY]: entry },
        },
      })
      probe(`transform:ok part=${partID} len=${markdown.length}`)
    } catch (err) {
      probe(`transform:fail part=${partID} err=${String(err)}`)
      try {
        await api.client.part.delete({ sessionID, messageID, partID })
        probe(`delete:ok part=${partID}`)
        await api.client.session.prompt({
          sessionID,
          noReply: true,
          parts: [{ type: "text", text: markdown }],
        })
        probe(`prompt:ok session=${sessionID}`)
      } catch (err2) {
        probe(`fallback:fail err=${String(err2)}`)
      }
    }
  }

  const onViz = (entry: ServerVizEntry, sessionID?: string) => {
    setSidebarViz(entry, sessionID)
    ensureSidebarOpen(api)
    probe(`sidebar:viz id=${entry.id} kind=${entry.kind} session=${sessionID ?? "-"}`)
  }

  api.event.on("message.part.updated", (e: any) => {
    const part = e?.properties?.part
    const sessionID = e?.properties?.sessionID
    if (part?.type === "tool" && part.state?.status === "completed") {
      const metadata = part.state.metadata
      const viz = metadata?.[VIZ_METADATA_KEY]
      probe(`event:part tool=${part.tool ?? "?"} hasViz=${!!viz} session=${sessionID ?? "-"}`)
      if (viz && isVizKind(viz.kind)) {
        const entry = viz as ServerVizEntry
        onViz(entry, sessionID ?? entry.sessionID)
        void showInline(part, entry)
      }
    }
  })
  probe("init:events")

  api.event.on("tui.command.execute", (e: any) => {
    const cmd = e?.properties?.command
    if (typeof cmd !== "string" || !cmd.startsWith(SIGNAL_PREFIX)) return
    try {
      const signal = JSON.parse(cmd.slice(SIGNAL_PREFIX.length))
      probe(`event:signal t=${signal.t ?? "?"} id=${signal.id ?? "-"} hasEntry=${!!signal.entry}`)
      if (signal.t === "viz" && signal.entry && isVizKind(signal.entry.kind)) {
        onViz(signal.entry as ServerVizEntry, signal.sessionID)
      }
    } catch (err) {
      probe(`event:signal parse-error ${String(err)}`)
    }
  })

  probe("init:done")
}

export default { id: PLUGIN_ID, tui }
