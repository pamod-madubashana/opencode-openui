import { z } from "zod"
import type { ToolContext } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"
import { LIMITS, VIZ_METADATA_KEY } from "../shared/constants"
import type { Registry } from "./registry"
import type { SignalMessage } from "../shared/types"
import { parseViz, VIZ_VERSION } from "../shared/viz"

const TOOL_LIST = "workspace_list"
const TOOL_CREATE = "workspace_create"
const TOOL_READ = "workspace_read"
const TOOL_WRITE = "workspace_write"
const TOOL_STOP = "workspace_stop"
const TOOL_SHOW = "workspace_show"

export function createTools(deps: {
  bridge: import("./pty-bridge").PtyBridge
  registry: Registry
  publishSignal: (signal: SignalMessage) => Promise<void>
  directory: string
}) {
  const { bridge, registry, publishSignal, directory } = deps

  return {
    [TOOL_LIST]: tool({
      description: "List all workspace terminals with their status and creation time.",
      args: {},
      execute: async (_args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }
        const records = registry.list()
        const summaries = records.map((r) => ({
          id: r.id,
          title: r.title,
          status: r.status,
          origin: r.origin,
          createdAt: r.createdAt,
          exitCode: r.exitCode,
        }))
        return { title: "Workspace Terminals", output: JSON.stringify(summaries, null, 2) }
      },
    }),

    [TOOL_CREATE]: tool({
      description: "Create a new terminal workspace session.",
      args: {
        command: z.string().optional(),
        args: z.array(z.string()).optional(),
        cwd: z.string().optional(),
        title: z.string().optional(),
      },
      execute: async (args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }

        const { command, args: cmdArgs, cwd, title } = args
        const cmd = command || "/bin/bash"
        const cmdArgsFull = cmdArgs || []

        let allowed = false
        try {
          await ctx.ask({
            permission: "bash",
            patterns: [cmd, ...cmdArgsFull].filter(Boolean),
            always: [],
            metadata: { tool: TOOL_CREATE, command: cmd, cwd },
          })
          allowed = true
        } catch {
          allowed = false
        }
        if (!allowed) return { title: "denied", output: "bash permission denied" }

        try {
          const pty = await bridge.create({
            command: cmd,
            args: cmdArgs,
            cwd,
            title,
            sessionID: ctx.sessionID,
          })

          await publishSignal({
            t: "adopt" as const,
            id: pty.id,
            sessionID: ctx.sessionID,
            title: pty.title || cmd,
          })

          return {
            title: "Terminal Created",
            output: `pty created: ${pty.id}\ncommand: ${cmd}\ncwd: ${cwd ?? directory}\nstatus: running`,
            metadata: { terminal: pty.id },
          }
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : "unknown error creating pty"
          return { title: "error", output: message }
        }
      },
    }),

    [TOOL_READ]: tool({
      description: "Read terminal output. Supports offset and line limits.",
      args: {
        id: z.string(),
        offset: z.number().optional(),
        lines: z.number().optional(),
      },
      execute: async (args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }
        const { id, offset, lines } = args
        const result = await bridge.read(id, offset ?? undefined, lines ?? undefined)
        const linesText = result.text.split("\n").slice(0, 100).join("\n")
        return {
          title: `Terminal ${result.id}`,
          output: linesText || "(no output)",
          metadata: {
            cursor: result.cursor,
            status: result.status,
            exitCode: result.exitCode,
          },
        }
      },
    }),

    [TOOL_WRITE]: tool({
      description: "Write input to a terminal. Optionally sends enter (CR) after input.",
      args: {
        id: z.string(),
        input: z.string(),
        enter: z.boolean().optional(),
      },
      execute: async (args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }
        const { id, input, enter } = args
        const data = input + (enter !== false ? "\r" : "")

        const sent = bridge.sendInput(id, data)
        if (!sent) {
          const record = registry.get(id)
          if (record?.status === "exited") {
            return { title: "error", output: "terminal has exited" }
          }
          return { title: "error", output: "terminal not attached" }
        }

        return { title: "Input Sent", output: `sent ${data.length} bytes to terminal ${id}` }
      },
    }),

    [TOOL_STOP]: tool({
      description: "Close a terminal and persist history. Destructive; agent-created terminals only.",
      args: {
        id: z.string(),
      },
      execute: async (_args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }
        const { id } = _args

        const record = registry.get(id)
        if (!record) return { title: "error", output: "unknown terminal id" }
        if (record.origin !== "agent") {
          return {
            title: "error",
            output: `cannot stop terminal ${id}: origin is ${record.origin}, expected "agent"`,
          }
        }

        try {
          await bridge.stop(id)
          await publishSignal({
            t: "release" as const,
            id,
            sessionID: ctx.sessionID,
          })
          return { title: "Terminal Closed", output: `terminal ${id} closed and history persisted` }
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "unknown error stopping terminal"
          return { title: "error", output: message }
        }
      },
    }),

    [TOOL_SHOW]: tool({
      description: "Show a visualization in the workspace. The payload is validated against the viz schema.",
      args: {
        payload: z.record(z.string(), z.unknown()),
      },
      execute: async (args, ctx: ToolContext) => {
        if (ctx.abort?.aborted) return { title: "aborted", output: "" }
        const raw = args.payload
        const parsed = parseViz(raw as never)
        if (parsed instanceof Error) return { title: "error", output: parsed.message }

        const entry: import("../shared/viz").ServerVizEntry = {
          ...parsed,
          version: VIZ_VERSION,
          time: Date.now(),
        } as import("../shared/viz").ServerVizEntry

        registry.setViz(entry)

        await publishSignal({
          t: "viz" as const,
          id: entry.id,
          sessionID: ctx.sessionID,
          entry,
        })

        return {
          title: "Visualization Added",
          output: `visualization stored: ${entry.id} (kind: ${entry.kind})`,
          metadata: { [VIZ_METADATA_KEY]: entry },
        }
      },
    }),
  }
}
