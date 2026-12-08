import type { ServerVizEntry } from "./viz"

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\r?\n/g, " ")
}

function childrenOf(node: any): any[] {
  const raw = node?.props?.children
  return Array.isArray(raw) ? raw : []
}

function barLine(label: string, value: number, max: number, width = 24): string {
  const safeMax = max > 0 ? max : 1
  const filled = Math.max(0, Math.min(width, Math.round((value / safeMax) * width)))
  const bar = "█".repeat(filled) + "░".repeat(width - filled)
  const num = Number.isInteger(value) ? String(value) : value.toFixed(1)
  return `${label.padEnd(16)} ${bar} ${num}`
}

function elementToMarkdown(node: any): string {
  if (node == null) return ""
  if (node.type !== "element") return String(node.text ?? "")
  const props = node.props ?? {}
  switch (node.typeName) {
    case "TextContent": {
      const text = String(props.text ?? "")
      const variant = props.variant
      if (variant === "accent") return `**${text}**`
      if (variant === "success") return `✅ ${text}`
      if (variant === "warning") return `⚠️ ${text}`
      if (variant === "error") return `❌ ${text}`
      if (variant === "muted") return `_${text}_`
      return text
    }
    case "CodeBlock": {
      const lang = String(props.language ?? "")
      const title = props.title ? `**${String(props.title)}**\n\n` : ""
      return `${title}\`\`\`${lang}\n${String(props.code ?? "")}\n\`\`\``
    }
    case "Badge": {
      const label = String(props.label ?? "")
      const variant = props.variant
      if (variant === "success") return `✅ ${label}`
      if (variant === "warning") return `⚠️ ${label}`
      if (variant === "error") return `❌ ${label}`
      if (variant === "info") return `ℹ️ ${label}`
      return `[${label}]`
    }
    case "Divider":
      return props.label ? `---\n**${String(props.label)}**\n---` : "---"
    case "Table": {
      const columns = (props.columns ?? []).map((c: unknown) => String(c ?? ""))
      const rows = (props.rows ?? []) as unknown[][]
      if (columns.length === 0) return ""
      const header = `| ${columns.map((c: string) => escapeCell(c)).join(" | ")} |`
      const sep = `| ${columns.map(() => "---").join(" | ")} |`
      const body = rows.map(
        (row) => `| ${(row ?? []).map((cell) => escapeCell(String(cell ?? ""))).join(" | ")} |`,
      )
      const title = props.title ? `**${String(props.title)}**\n` : ""
      return title + [header, sep, ...body].join("\n")
    }
    case "BarChart": {
      const data = (props.data ?? []) as Array<{ label?: unknown; value?: unknown }>
      const values = data.map((bar) => Number(bar.value) || 0)
      const scale = Number(props.maxValue) || Math.max(...values, 1)
      const title = props.title ? `**${String(props.title)}**\n` : ""
      const lines = data.map((bar) =>
        barLine(String(bar.label ?? ""), Number(bar.value) || 0, scale),
      )
      return title + lines.join("\n")
    }
    case "PieChart": {
      const data = (props.data ?? []) as Array<{ label?: unknown; value?: unknown }>
      const title = props.title ? `**${String(props.title)}**${props.donut ? " (donut)" : ""}\n` : ""
      const total = data.reduce((sum, slice) => sum + (Number(slice.value) || 0), 0) || 1
      const lines = data.map((slice) => {
        const value = Number(slice.value) || 0
        const pct = Math.round((value / total) * 100)
        return barLine(String(slice.label ?? ""), pct, 100, 20) + `  ${value}`
      })
      return title + lines.join("\n")
    }
    case "ProgressBar": {
      const value = Math.max(0, Math.min(100, Number(props.value ?? 0)))
      const label = props.label ? `${String(props.label)}` : ""
      return barLine(label || "progress", value, 100, 24) + ` ${value}%`
    }
    case "Button":
      return `[${String(props.label ?? "button")}]`
    case "Input": {
      const label = props.label ? `${String(props.label)}: ` : ""
      return `${label}[${String(props.placeholder ?? props.value ?? "")}]`
    }
    case "Card": {
      const title = props.title ? `### ${String(props.title)}\n\n` : ""
      const body = childrenOf(node)
        .map(elementToMarkdown)
        .filter(Boolean)
        .join("\n\n")
      return title + body
    }
    case "Stack": {
      const children = childrenOf(node)
        .map(elementToMarkdown)
        .filter(Boolean)
      if (props.direction === "horizontal") {
        return children.join(" · ")
      }
      return children.join("\n\n")
    }
    default: {
      return childrenOf(node)
        .map(elementToMarkdown)
        .filter(Boolean)
        .join("\n\n")
    }
  }
}

function tableMarkdown(title: string | undefined, columns: string[], rows: unknown[][]): string {
  if (columns.length === 0) return ""
  const header = `| ${columns.map((c: string) => escapeCell(c)).join(" | ")} |`
  const sep = `| ${columns.map(() => "---").join(" | ")} |`
  const body = rows.map(
    (row) => `| ${(row ?? []).map((cell) => escapeCell(String(cell ?? ""))).join(" | ")} |`,
  )
  const prefix = title ? `**${title}**\n` : ""
  return prefix + [header, sep, ...body].join("\n")
}

export function vizToMarkdown(entry: ServerVizEntry): string {
  const title = entry.title ? `### ${entry.title}\n\n` : ""
  switch (entry.kind) {
    case "text":
      return title + String(entry.data.text ?? "")
    case "markdown":
      return title + String(entry.data.markdown ?? "")
    case "table":
      return title + tableMarkdown(undefined, entry.data.columns, entry.data.rows)
    case "bars": {
      const bars = entry.data.bars
      const scale = Math.max(...bars.map((bar) => bar.value), 1)
      return title + bars.map((bar) => barLine(bar.label, bar.value, scale)).join("\n")
    }
    case "openui": {
      const root = (entry.data as { root?: unknown }).root
      return title + elementToMarkdown(root)
    }
    default:
      return title
  }
}

export function isVizKind(kind: unknown): boolean {
  return (
    kind === "openui" ||
    kind === "table" ||
    kind === "bars" ||
    kind === "markdown" ||
    kind === "text"
  )
}
