import { promises as fs } from "node:fs"
import path from "node:path"
import type { PluginInput, Hooks } from "@opencode-ai/plugin"
import type { Model } from "@opencode-ai/sdk"
import { Registry } from "./server/registry"
import { PtyBridge } from "./server/pty-bridge"
import { createTools } from "./server/tools"
import { createOpenUITools, getSystemPrompt } from "./openui/tools"
import {
  PLUGIN_ID,
  STATE_DIR,
  SIGNAL_PREFIX,
  VIZ_METADATA_KEY,
} from "./shared/constants"
import type { SignalMessage } from "./shared/types"

export interface PluginOptions {
  openui?: {
    systemPrompt?: boolean
  }
}

const serverPlugin = async (input: PluginInput, options: PluginOptions = {}): Promise<Hooks> => {
  const stateDir = path.join(input.directory, STATE_DIR)
  const registry = new Registry(stateDir)
  await registry.load()

  const publishSignal = async (signal: SignalMessage): Promise<void> => {
    try {
      await input.client.tui.executeCommand({
        body: { command: SIGNAL_PREFIX + JSON.stringify(signal) },
        query: { directory: input.directory },
      })
    } catch {
      // best-effort: visualizations also travel on tool result metadata
    }
  }

  const bridge = new PtyBridge({
    serverUrl: input.serverUrl.toString(),
    directory: input.directory,
    api: input.client,
    registry,
    publishSignal,
  })
  await bridge.start()

  const workspaceTools = createTools({ bridge, registry, publishSignal, directory: input.directory })
  const openuiTools = createOpenUITools({ registry, publishSignal, directory: input.directory })

  const tools: Hooks["tool"] = {
    ...workspaceTools,
    ...openuiTools,
  }

  const hooks: Hooks = {
    tool: tools,
  }

  const enableOpenUIPrompt = options.openui?.systemPrompt !== false
  if (enableOpenUIPrompt) {
    hooks["experimental.chat.system.transform"] = async (
      _input: { sessionID?: string; model: Model },
      output: { system: string[] }
    ) => {
      output.system.push(getSystemPrompt())
    }
  }

  hooks.dispose = async () => {
    await bridge.dispose()
    await registry.flush()
  }

  return hooks
}

export default { id: PLUGIN_ID, server: serverPlugin }