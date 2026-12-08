import assert from "node:assert/strict"
import { test } from "node:test"
import { createParser } from "@openuidev/lang-core"
import type { ElementNode } from "@openuidev/lang-core"
import type { ToolContext } from "@opencode-ai/plugin"
import { createOpenUITools, getSystemPrompt, openuiLibrary } from "../src/openui/tools"
import { buildLayout } from "../src/openui/layout"
import type { LayoutNode, ThemeColors } from "../src/openui/layout"
import { parseViz, VIZ_VERSION } from "../src/shared/viz"
import type { ServerVizEntry } from "../src/shared/viz"
import { VIZ_METADATA_KEY } from "../src/shared/constants"
import type { Registry } from "../src/server/registry"
import type { SignalMessage } from "../src/shared/types"

type ToolResultObj = {
  title?: string
  output: string
  metadata?: Record<string, any>
}

const theme: ThemeColors = {
  fg: "#ffffff",
  muted: "#888888",
  accent: "#00aaff",
  green: "#00ff00",
  yellow: "#ffff00",
  red: "#ff0000",
  blue: "#0000ff",
  bg: "#000000",
  border: "#555555",
}

function makeCtx(sessionID = "sess-test"): ToolContext {
  return {
    sessionID,
    messageID: "msg-1",
    agent: "build",
    directory: "/tmp",
    worktree: "/tmp",
    abort: new AbortController().signal,
    metadata() {},
    async ask() {},
  }
}

function makeTools() {
  const viz: ServerVizEntry[] = []
  const signals: SignalMessage[] = []
  const registry = {
    setViz(entry: ServerVizEntry) {
      viz.push(entry)
    },
  } as unknown as Registry
  const publishSignal = async (signal: SignalMessage) => {
    signals.push(signal)
  }
  const tools = createOpenUITools({ registry, publishSignal, directory: "/tmp" })
  return { tools, viz, signals }
}

function asObj(res: unknown): ToolResultObj {
  if (typeof res === "string") return { output: res }
  return res as ToolResultObj
}

const parser = createParser(openuiLibrary.toJSONSchema(), openuiLibrary.root)

function parseRoot(code: string): ElementNode {
  const result = parser.parse(code)
  assert.ok(result.root, `expected parse root for: ${code}`)
  return result.root as ElementNode
}

function collectTexts(node: LayoutNode): Array<{ text: string; style: { fg?: string } }> {
  if (node.kind === "text" || node.kind === "code") {
    return [{ text: node.text, style: node.style }]
  }
  return node.children.flatMap((child) => collectTexts(child))
}

test("parseViz accepts openui payload and rejects invalid", () => {
  const openui = {
    version: VIZ_VERSION,
    id: "openui-1",
    kind: "openui",
    title: "T",
    data: {
      root: { type: "element" },
      meta: { incomplete: false, unresolved: [], orphaned: [], statementCount: 1, errors: [] },
    },
  }
  assert.ok(parseViz(openui))
  assert.equal(parseViz({ ...openui, version: 99 }), undefined)
  assert.equal(parseViz({ ...openui, kind: "unknown" }), undefined)
  assert.ok(parseViz({ version: 1, id: "t1", kind: "table", data: { columns: ["a"], rows: [["1"]] } }))
  assert.ok(parseViz({ version: 1, id: "b1", kind: "bars", data: { bars: [{ label: "x", value: 1 }] } }))
  assert.ok(parseViz({ version: 1, id: "x1", kind: "text", data: { text: "hello" } }))
  assert.ok(parseViz({ version: 1, id: "m1", kind: "markdown", data: { markdown: "# hi" } }))
  assert.equal(parseViz({ version: 1, id: "b2", kind: "bars", data: { bars: [] } }), undefined)
})

test("getSystemPrompt includes the component library", () => {
  const prompt = getSystemPrompt()
  assert.ok(prompt.length > 500)
  for (const name of ["TextContent", "Stack", "Table", "BarChart", "ProgressBar", "CodeBlock"]) {
    assert.ok(prompt.includes(name), `prompt should mention ${name}`)
  }
})

test("openui_parse returns a structured result", async () => {
  const { tools } = makeTools()
  const res = asObj(await tools.openui_parse.execute({ code: 'root = Stack([TextContent("hi")], "horizontal", 2)' }, makeCtx()))
  const meta = res.metadata
  assert.ok(meta, "expected metadata")
  assert.equal(meta.hasRoot, true)
  assert.equal(meta.errors, 0)
  assert.ok(meta.statementCount >= 1)
  const out = JSON.parse(res.output)
  assert.equal(out.root.typeName, "Stack")
  assert.equal(out.root.props.direction, "horizontal")
})

test("openui_parse flags invalid input", async () => {
  const { tools } = makeTools()
  const res = asObj(await tools.openui_parse.execute({ code: "" }, makeCtx()))
  const meta = res.metadata
  assert.ok(meta, "expected metadata")
  assert.ok(meta.hasRoot === false || meta.errors > 0, "invalid input should not be clean")
})

test("openui_render stores a viz entry and publishes a signal", async () => {
  const { tools, viz, signals } = makeTools()
  const res = asObj(
    await tools.openui_render.execute({ code: 'root = Stack([TextContent("hi")])' }, makeCtx())
  )
  assert.equal(res.title, "OpenUI Rendered")
  const entry = res.metadata?.[VIZ_METADATA_KEY] as ServerVizEntry
  assert.ok(entry, "expected visualization metadata")
  assert.equal(entry.kind, "openui")
  assert.equal(viz.length, 1)
  assert.equal(viz[0]?.id, entry.id)
  assert.equal(signals.length, 1)
  assert.equal(signals[0]?.t, "viz")
  assert.equal((signals[0] as { sessionID?: string } | undefined)?.sessionID, "sess-test")
})

test("openui_render routes the signal with an explicit sessionID", async () => {
  const { tools, signals } = makeTools()
  await tools.openui_render.execute({ code: "root = Stack([])", sessionID: "sess-explicit" }, makeCtx())
  assert.equal((signals[0] as { sessionID?: string } | undefined)?.sessionID, "sess-explicit")
})

test("openui_render reports a parse error without storing a viz", async () => {
  const { tools, viz, signals } = makeTools()
  const res = asObj(await tools.openui_render.execute({ code: "" }, makeCtx()))
  assert.equal(res.title, "Parse Error")
  assert.equal(viz.length, 0)
  assert.equal(signals.length, 0)
})

test("openui_components lists all 12 components", async () => {
  const { tools } = makeTools()
  const res = asObj(await tools.openui_components.execute({}, makeCtx()))
  const list = JSON.parse(res.output) as Array<{ name: string }>
  assert.equal(list.length, 12)
  assert.equal(res.metadata?.count, 12)
  const names = new Set(list.map((c) => c.name))
  for (const name of ["Table", "ProgressBar", "Card", "Badge", "CodeBlock"]) {
    assert.ok(names.has(name), `missing component ${name}`)
  }
})

test("openui_prompt returns a non-empty library prompt", async () => {
  const { tools } = makeTools()
  const res = asObj(await tools.openui_prompt.execute({}, makeCtx()))
  assert.ok((res.metadata?.promptLength ?? 0) > 0)
  assert.ok(res.output.includes("Stack"))
})

test("buildLayout maps TextContent variants to theme colors", () => {
  const root = parseRoot('root = Stack([TextContent("done", "success")])')
  const layout = buildLayout(root, theme)
  const texts = collectTexts(layout)
  const done = texts.find((t) => t.text === "done")
  assert.ok(done, "expected text node")
  assert.equal(done?.style.fg, theme.green)
})

test("buildLayout maps schema direction to flex direction", () => {
  const horizontal = buildLayout(parseRoot('root = Stack([TextContent("a")], "horizontal", 3)'), theme)
  assert.equal(horizontal.kind, "box")
  if (horizontal.kind === "box") {
    assert.equal(horizontal.style.flexDirection, "row")
    assert.equal(horizontal.style.gap, 3)
  }
  const vertical = buildLayout(parseRoot('root = Stack([TextContent("a")], "vertical")'), theme)
  assert.equal(vertical.kind, "box")
  if (vertical.kind === "box") {
    assert.equal(vertical.style.flexDirection, "column")
  }
  const defaulted = buildLayout(parseRoot('root = Stack([TextContent("a")])'), theme)
  assert.equal(defaulted.kind, "box")
  if (defaulted.kind === "box") {
    assert.equal(defaulted.style.flexDirection, "column")
  }
})

test("buildLayout builds a bordered card with title", () => {
  const root = parseRoot('root = Card("Stats", [TextContent("x")])')
  const layout = buildLayout(root, theme)
  assert.equal(layout.kind, "box")
  if (layout.kind !== "box") return
  assert.equal(layout.style.border, true)
  assert.equal(layout.style.borderColor, theme.border)
  const texts = collectTexts(layout)
  assert.equal(texts[0]?.text, "Stats")
  assert.ok(texts.some((t) => t.text === "x"))
})

test("buildLayout renders table header and rows", () => {
  const root = parseRoot('root = Table(["Name", "Age"], [["Ann", 30]], "People")')
  const layout = buildLayout(root, theme)
  const texts = collectTexts(layout).map((t) => t.text)
  assert.ok(texts.some((t) => t.includes("People")), "table title")
  assert.ok(texts.some((t) => t.includes("Name")), "header column")
  assert.ok(texts.some((t) => t.includes("Ann")), "row cell")
  assert.ok(texts.some((t) => t.includes("30")), "numeric cell")
})

test("buildLayout renders a bar chart with values", () => {
  const root = parseRoot(
    'root = BarChart([{label: "A", value: 50}, {label: "B", value: 100}], "Hits", 100)'
  )
  const layout = buildLayout(root, theme)
  const texts = collectTexts(layout).map((t) => t.text)
  assert.ok(texts.some((t) => t.includes("Hits")), "chart title")
  assert.ok(texts.some((t) => t.trim() === "50"), "first value")
  assert.ok(texts.some((t) => t.trim() === "100"), "second value")
})

test("buildLayout renders a progress bar at 50 percent", () => {
  const root = parseRoot('root = ProgressBar(50, "Load")')
  const layout = buildLayout(root, theme)
  const texts = collectTexts(layout).map((t) => t.text)
  assert.ok(texts.some((t) => t.startsWith("Load")), "progress label")
  assert.ok(texts.some((t) => t === "█".repeat(10)), "filled portion")
  assert.ok(texts.some((t) => t.includes("50%")), "percentage text")
})

test("buildLayout renders a badge with variant color", () => {
  const root = parseRoot('root = Badge("OK", "success")')
  const layout = buildLayout(root, theme)
  const badge = collectTexts(layout).find((t) => t.text === "[OK]")
  assert.ok(badge, "expected badge text")
  assert.equal(badge?.style.fg, theme.green)
})

test("buildLayout falls back for unknown components", () => {
  const node: ElementNode = { type: "element", typeName: "Mystery", props: {}, partial: false }
  const layout = buildLayout(node, theme)
  assert.equal(layout.kind, "text")
  if (layout.kind !== "text") return
  assert.ok(layout.text.includes("[unknown: Mystery"))
})
