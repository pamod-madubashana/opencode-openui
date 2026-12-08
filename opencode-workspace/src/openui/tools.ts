import { z } from "zod"
import type { ToolContext } from "@opencode-ai/plugin"
import { tool } from "@opencode-ai/plugin"
import { createParser, createLibrary, defineComponent, generateSystemPrompt } from "@openuidev/lang-core"
import { VIZ_METADATA_KEY, SIGNAL_PREFIX } from "../shared/constants"
import { VIZ_VERSION } from "../shared/viz"
import type { Registry } from "../server/registry"
import type { SignalMessage } from "../shared/types"
import type { ServerVizEntry } from "../shared/viz"

const TextContent = defineComponent({
  name: "TextContent",
  description: "Plain text content block.",
  props: z.object({
    text: z.string().describe("Text to display"),
    variant: z.enum(["default", "muted", "accent", "success", "warning", "error"]).optional(),
  }),
  component: null,
})

const Card = defineComponent({
  name: "Card",
  description: "A bordered container with optional title.",
  props: z.object({
    title: z.string().optional().describe("Card title"),
    children: z.array(z.any()).optional().describe("Child elements"),
  }),
  component: null,
})

const Stack = defineComponent({
  name: "Stack",
  description: "Vertical or horizontal layout container.",
  props: z.object({
    children: z.array(z.any()).describe("Child elements"),
    direction: z.enum(["vertical", "horizontal"]).optional().describe("Stack direction"),
    gap: z.number().optional().describe("Gap between children in cells"),
  }),
  component: null,
})

const Table = defineComponent({
  name: "Table",
  description: "Tabular data display with headers and rows.",
  props: z.object({
    columns: z.array(z.string()).describe("Column headers"),
    rows: z.array(z.array(z.union([z.string(), z.number(), z.boolean(), z.null()]))).describe("Row data"),
    title: z.string().optional().describe("Table title"),
  }),
  component: null,
})

const BarChart = defineComponent({
  name: "BarChart",
  description: "Horizontal bar chart for comparing values.",
  props: z.object({
    data: z.array(z.object({
      label: z.string().describe("Bar label"),
      value: z.number().describe("Bar value"),
      color: z.string().optional().describe("Bar color"),
    })).describe("Chart data points"),
    title: z.string().optional().describe("Chart title"),
    maxValue: z.number().optional().describe("Max scale value"),
  }),
  component: null,
})

const PieChart = defineComponent({
  name: "PieChart",
  description: "Pie/donut chart for proportions.",
  props: z.object({
    data: z.array(z.object({
      label: z.string().describe("Slice label"),
      value: z.number().describe("Slice value"),
      color: z.string().optional().describe("Slice color"),
    })).describe("Chart data points"),
    title: z.string().optional().describe("Chart title"),
    donut: z.boolean().optional().describe("Render as donut"),
  }),
  component: null,
})

const Button = defineComponent({
  name: "Button",
  description: "Interactive button with optional action.",
  props: z.object({
    label: z.string().describe("Button text"),
    variant: z.enum(["default", "primary", "danger", "ghost"]).optional().describe("Button style"),
    action: z.any().optional().describe("Action to run on click"),
  }),
  component: null,
})

const Input = defineComponent({
  name: "Input",
  description: "Text input field.",
  props: z.object({
    label: z.string().optional().describe("Input label"),
    placeholder: z.string().optional().describe("Placeholder text"),
    value: z.string().optional().describe("Current value"),
    type: z.enum(["text", "number", "email", "password"]).optional().describe("Input type"),
  }),
  component: null,
})

const Badge = defineComponent({
  name: "Badge",
  description: "Small status badge/indicator.",
  props: z.object({
    label: z.string().describe("Badge text"),
    variant: z.enum(["default", "success", "warning", "error", "info"]).optional().describe("Badge style"),
  }),
  component: null,
})

const ProgressBar = defineComponent({
  name: "ProgressBar",
  description: "Horizontal progress indicator.",
  props: z.object({
    value: z.number().min(0).max(100).describe("Progress percentage (0-100)"),
    label: z.string().optional().describe("Progress label"),
    variant: z.enum(["default", "success", "warning", "error"]).optional().describe("Progress style"),
  }),
  component: null,
})

const Divider = defineComponent({
  name: "Divider",
  description: "Horizontal separator line.",
  props: z.object({
    label: z.string().optional().describe("Optional label on divider"),
  }),
  component: null,
})

const CodeBlock = defineComponent({
  name: "CodeBlock",
  description: "Monospace code/display block.",
  props: z.object({
    code: z.string().describe("Code content"),
    language: z.string().optional().describe("Language identifier"),
    title: z.string().optional().describe("Block title"),
  }),
  component: null,
})

export const openuiLibrary = createLibrary({
  components: [
    TextContent,
    Card,
    Stack,
    Table,
    BarChart,
    PieChart,
    Button,
    Input,
    Badge,
    ProgressBar,
    Divider,
    CodeBlock,
  ],
  componentGroups: [
    {
      name: "Layout",
      components: ["Stack", "Card", "Divider"],
      notes: ["Stack for vertical/horizontal layout", "Card for bordered containers"],
    },
    {
      name: "Content",
      components: ["TextContent", "CodeBlock", "Badge"],
      notes: ["TextContent for plain text", "CodeBlock for monospace display"],
    },
    {
      name: "Data",
      components: ["Table", "BarChart", "PieChart", "ProgressBar"],
      notes: ["Table for tabular data", "Charts for visualizations"],
    },
    {
      name: "Interactive",
      components: ["Button", "Input"],
      notes: ["Button for actions", "Input for user input"],
    },
  ],
  root: "Stack",
  id: "opencode-workspace",
})

export type OpenUILibrary = typeof openuiLibrary

const schema = openuiLibrary.toJSONSchema()
const parser = createParser(schema, openuiLibrary.root)

function makeVizEntry(title: string, root: unknown, meta: {
  incomplete: boolean
  unresolved: string[]
  orphaned: string[]
  statementCount: number
  errors: Array<{ code: string; message: string; severity?: string }>
}): ServerVizEntry {
  return {
    version: VIZ_VERSION,
    id: `openui-${crypto.randomUUID()}`,
    kind: "openui",
    title,
    data: { root, meta },
    time: Date.now(),
  }
}

export function createOpenUITools(deps: {
  registry: Registry
  publishSignal: (signal: SignalMessage) => Promise<void>
  directory: string
}) {
  const { registry, publishSignal, directory } = deps

  return {
    openui_parse: tool({
      description:
        "Parse OpenUI Lang text into a structured element tree. Returns JSON with the root element, children, and any errors.",
      args: {
        code: z.string().describe("OpenUI Lang source code to parse"),
      },
      async execute(args) {
        const result = parser.parse(args.code)
        return {
          title: "OpenUI Parse Result",
          output: JSON.stringify({ root: result.root, meta: result.meta }, null, 2),
          metadata: {
            statementCount: result.meta.statementCount,
            errors: result.meta.errors.length,
            hasRoot: !!result.root,
          },
        }
      },
    }),

    openui_render: tool({
      description:
        "Render OpenUI Lang as a visualization. The output is structured UI that OpenCode's TUI will display.",
      args: {
        code: z.string().describe("OpenUI Lang source code to render"),
        title: z.string().optional().describe("Optional title for the rendered UI"),
        sessionID: z.string().optional().describe("Session ID for signal routing"),
      },
      async execute(args, ctx: ToolContext) {
        const result = parser.parse(args.code)
        if (!result.root) {
          return {
            title: "Parse Error",
            output: `Failed to parse:\n${result.meta.errors.map((e) => `  ${e.code}: ${e.message}`).join("\n")}`,
          }
        }
        const vizEntry = makeVizEntry(args.title ?? "OpenUI Render", result.root, result.meta)
        registry.setViz(vizEntry)

        await publishSignal({
          t: "viz",
          id: vizEntry.id,
          sessionID: args.sessionID ?? ctx.sessionID,
          entry: vizEntry,
        })

        return {
          title: "OpenUI Rendered",
          output: `Rendered (${result.meta.statementCount} statements, ${result.meta.errors.length} errors)`,
          metadata: { [VIZ_METADATA_KEY]: vizEntry },
        }
      },
    }),

    openui_prompt: tool({
      description:
        "Get the OpenUI Lang system prompt. Include this in your system prompt to enable OpenUI Lang generation.",
      args: {},
      async execute() {
        const prompt = generateSystemPrompt({
          library: openuiLibrary.toSpec(),
          promptOptions: {
            preamble: "You are generating UI for OpenCode's terminal interface. Use OpenUI Lang to describe the UI.",
            toolCalls: false,
            bindings: false,
          },
        })
        return {
          title: "OpenUI System Prompt",
          output: prompt,
          metadata: { promptLength: prompt.length },
        }
      },
    }),

    openui_components: tool({
      description:
        "List all available OpenUI components with their props and descriptions.",
      args: {},
      async execute() {
        const components = Object.entries(openuiLibrary.components).map(
          ([name, comp]) => ({
            name,
            description: comp.description,
            props: Object.keys(comp.props.shape ?? {}),
          })
        )
        return {
          title: "OpenUI Components",
          output: JSON.stringify(components, null, 2),
          metadata: { count: components.length },
        }
      },
    }),
  }
}

export function getSystemPrompt(): string {
  return generateSystemPrompt({
    library: openuiLibrary.toSpec(),
    promptOptions: {
      preamble: "You are generating UI for OpenCode's terminal interface. Use OpenUI Lang to describe the UI.",
      toolCalls: false,
      bindings: false,
    },
  })
}