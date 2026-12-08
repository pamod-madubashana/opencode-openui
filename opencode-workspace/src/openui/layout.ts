import type { ElementNode } from "@openuidev/lang-core"

export type ThemeColors = {
  fg: string
  muted: string
  accent: string
  green: string
  yellow: string
  red: string
  blue: string
  bg: string
  border: string
}

export type StyleProps = {
  flexDirection?: "column" | "row" | undefined
  gap?: number | undefined
  width?: string | number
  height?: number
  minWidth?: number
  border?: boolean
  borderColor?: string
  fg?: string
  bg?: string
  padding?: number
  margin?: number
  alignItems?: string
  justifyContent?: string
  textAlign?: string
  fontFamily?: string
}

export type LayoutNode =
  | { kind: "box"; style: StyleProps; children: LayoutNode[] }
  | { kind: "text"; style: StyleProps; text: string }
  | { kind: "scrollbox"; style: StyleProps; children: LayoutNode[] }
  | { kind: "code"; style: StyleProps; text: string; language?: string }

function variantColor(variant: string | undefined, theme: ThemeColors): { fg?: string; bg?: string } {
  if (!variant) return {}
  switch (variant) {
    case "muted":
      return { fg: theme.muted }
    case "accent":
    case "primary":
      return { fg: theme.accent }
    case "success":
      return { fg: theme.green }
    case "warning":
      return { fg: theme.yellow }
    case "error":
    case "danger":
      return { fg: theme.red }
    case "info":
      return { fg: theme.blue }
    case "ghost":
      return { fg: theme.muted }
    default:
      return {}
  }
}

function extractChildren(node: ElementNode): ElementNode[] {
  const childNodes = node.props.children
  if (Array.isArray(childNodes)) {
    return childNodes.filter(
      (child): child is ElementNode => child && typeof child === "object" && (child as ElementNode).type === "element"
    )
  }
  return []
}

function buildTextContent(node: ElementNode, theme: ThemeColors): LayoutNode {
  const text = String(node.props.text ?? "")
  const variant = node.props.variant as string | undefined
  const colors = variantColor(variant, theme)
  return {
    kind: "text",
    style: { fg: colors.fg, bg: colors.bg },
    text,
  }
}

function buildCard(node: ElementNode, theme: ThemeColors): LayoutNode {
  const title = node.props.title as string | undefined
  const children = extractChildren(node).map((child) => buildLayout(child, theme))
  const childNodes: LayoutNode[] = []
  if (title) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg, margin: 1 },
      text: title,
    })
  }
  childNodes.push(...children)
  return {
    kind: "box",
    style: { flexDirection: "column", border: true, borderColor: theme.border, padding: 1, gap: 1 },
    children: childNodes,
  }
}

function buildStack(node: ElementNode, theme: ThemeColors): LayoutNode {
  const raw = String(node.props.direction ?? "vertical")
  const direction: "column" | "row" = raw === "horizontal" || raw === "row" ? "row" : "column"
  const gap = (node.props.gap as number) ?? 0
  const children = extractChildren(node).map((child) => buildLayout(child, theme))
  return {
    kind: "box",
    style: { flexDirection: direction, gap },
    children,
  }
}

function buildTable(node: ElementNode, theme: ThemeColors): LayoutNode {
  const columns = (node.props.columns as string[]) ?? []
  const rows = (node.props.rows as (string | number | boolean | null)[][]) ?? []
  const title = node.props.title as string | undefined

  const colWidths = columns.map((col, i) => {
    const maxCell = Math.max(
      col.length,
      ...rows.map((row) => String(row[i] ?? "").length)
    )
    return Math.min(maxCell + 2, 40)
  })

  const childNodes: LayoutNode[] = []
  if (title) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg, margin: 1 },
      text: title,
    })
  }

  const headerCells = columns.map((col, i) => ({
    kind: "text" as const,
    style: { fg: theme.accent, width: colWidths[i], padding: 1 },
    text: col.padEnd(colWidths[i] ?? 0),
  }))
  childNodes.push({
    kind: "box",
    style: { flexDirection: "row", border: true, borderColor: theme.border },
    children: headerCells,
  })

  for (const row of rows) {
    const cells = row.map((cell, i) => ({
      kind: "text" as const,
      style: { fg: theme.fg, width: colWidths[i] ?? 0, padding: 1 },
      text: String(cell === null ? "—" : cell).padEnd(colWidths[i] ?? 0),
    }))
    childNodes.push({
      kind: "box",
      style: { flexDirection: "row" },
      children: cells,
    })
  }

  return {
    kind: "box",
    style: { flexDirection: "column", gap: 0 },
    children: childNodes,
  }
}

function buildBarChart(node: ElementNode, theme: ThemeColors): LayoutNode {
  const data = (node.props.data as Array<{ label: string; value: number; color?: string }>) ?? []
  const title = node.props.title as string | undefined
  const maxValue = (node.props.maxValue as number) ?? Math.max(...data.map((d) => d.value), 1)

  const childNodes: LayoutNode[] = []
  if (title) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg, margin: 1 },
      text: title,
    })
  }

  for (const item of data) {
    const pct = Math.round(Math.min(100, Math.max(0, (item.value / maxValue) * 100)))
    const barColor = item.color ?? theme.accent
    childNodes.push({
      kind: "box",
      style: { flexDirection: "row", alignItems: "center", gap: 1 },
      children: [
        {
          kind: "text",
          style: { fg: theme.fg, width: 20 },
          text: item.label.slice(0, 18).padEnd(18),
        },
        {
          kind: "box",
          style: { width: `${pct}%`, bg: barColor, height: 1, minWidth: 2 },
          children: [],
        },
        {
          kind: "text",
          style: { fg: theme.muted, width: 10 },
          text: String(item.value),
        },
      ],
    })
  }

  return {
    kind: "box",
    style: { flexDirection: "column", gap: 0 },
    children: childNodes,
  }
}

function buildPieChart(node: ElementNode, theme: ThemeColors): LayoutNode {
  const data = (node.props.data as Array<{ label: string; value: number; color?: string }>) ?? []
  const title = node.props.title as string | undefined
  const total = data.reduce((sum, d) => sum + d.value, 0) || 1

  const childNodes: LayoutNode[] = []
  if (title) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg, margin: 1 },
      text: title,
    })
  }

  for (const item of data) {
    const pct = Math.round((item.value / total) * 100)
    childNodes.push({
      kind: "box",
      style: { flexDirection: "row", alignItems: "center", gap: 1 },
      children: [
        {
          kind: "text",
          style: { fg: theme.fg, width: 20 },
          text: item.label.slice(0, 18).padEnd(18),
        },
        {
          kind: "text",
          style: { fg: theme.accent, width: 6 },
          text: `${pct}%`,
        },
        {
          kind: "text",
          style: { fg: theme.muted },
          text: `(${item.value})`,
        },
      ],
    })
  }

  return {
    kind: "box",
    style: { flexDirection: "column", gap: 0 },
    children: childNodes,
  }
}

function buildButton(node: ElementNode, theme: ThemeColors, onAction?: (action: unknown) => void): LayoutNode {
  const label = String(node.props.label ?? "Button")
  const variant = (node.props.variant as string) ?? "default"
  const action = node.props.action
  const colors = variantColor(variant, theme)

  return {
    kind: "box",
    style: {
      border: variant !== "ghost",
      borderColor: colors.fg || theme.border,
      padding: 1,
      fg: colors.fg || theme.fg,
      bg: colors.bg,
      margin: 1,
    },
    children: [
      {
        kind: "text",
        style: { fg: colors.fg || theme.fg },
        text: `[${label}]`,
      },
    ],
  }
}

function buildInput(node: ElementNode, theme: ThemeColors): LayoutNode {
  const label = node.props.label as string | undefined
  const placeholder = node.props.placeholder as string | undefined
  const value = node.props.value as string | undefined
  const display = value ?? placeholder ?? ""

  const childNodes: LayoutNode[] = []
  if (label) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg, margin: 1 },
      text: `${label}:`,
    })
  }
  childNodes.push({
    kind: "box",
    style: { border: true, borderColor: theme.border, padding: 1, fg: theme.fg },
    children: [
      {
        kind: "text",
        style: { fg: value ? theme.fg : theme.muted },
        text: display,
      },
    ],
  })

  return {
    kind: "box",
    style: { flexDirection: "column", gap: 0 },
    children: childNodes,
  }
}

function buildBadge(node: ElementNode, theme: ThemeColors): LayoutNode {
  const label = String(node.props.label ?? "")
  const variant = (node.props.variant as string) ?? "default"
  const colors = variantColor(variant, theme)

  return {
    kind: "text",
    style: { fg: colors.fg || theme.fg, bg: colors.bg, padding: 1 },
    text: `[${label}]`,
  }
}

function buildProgressBar(node: ElementNode, theme: ThemeColors): LayoutNode {
  const value = Math.max(0, Math.min(100, Number(node.props.value ?? 0)))
  const label = node.props.label as string | undefined
  const variant = (node.props.variant as string) ?? "default"
  const filled = Math.round((value / 100) * 20)
  const empty = 20 - filled
  const colors = variantColor(variant, theme)
  const barColor = colors.fg || theme.accent

  const childNodes: LayoutNode[] = []
  if (label) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.fg },
      text: `${label}: `,
    })
  }
  childNodes.push(
    {
      kind: "text",
      style: { fg: barColor },
      text: "█".repeat(filled),
    },
    {
      kind: "text",
      style: { fg: theme.muted },
      text: "█".repeat(empty),
    },
    {
      kind: "text",
      style: { fg: theme.muted },
      text: ` ${value}%`,
    }
  )

  return {
    kind: "box",
    style: { flexDirection: "row", alignItems: "center", gap: 0 },
    children: childNodes,
  }
}

function buildDivider(node: ElementNode, theme: ThemeColors): LayoutNode {
  const label = node.props.label as string | undefined
  if (label) {
    return {
      kind: "text",
      style: { fg: theme.muted, margin: 1, textAlign: "center" },
      text: `── ${label} ──`,
    }
  }
  return {
    kind: "text",
    style: { fg: theme.muted, margin: 1 },
    text: "─".repeat(40),
  }
}

function buildCodeBlock(node: ElementNode, theme: ThemeColors): LayoutNode {
  const code = String(node.props.code ?? "")
  const language = node.props.language as string | undefined
  const title = node.props.title as string | undefined

  const childNodes: LayoutNode[] = []
  if (title || language) {
    childNodes.push({
      kind: "text",
      style: { fg: theme.muted, margin: 1 },
      text: title ?? language ?? "",
    })
  }
  childNodes.push({
    kind: "code",
    style: { fg: theme.fg, bg: "#1a1a1a", padding: 1, fontFamily: "monospace" },
    text: code,
    language,
  })

  return {
    kind: "box",
    style: { flexDirection: "column", gap: 0 },
    children: childNodes,
  }
}

export function buildLayout(node: ElementNode, theme: ThemeColors, onAction?: (action: unknown) => void): LayoutNode {
  switch (node.typeName) {
    case "TextContent":
      return buildTextContent(node, theme)
    case "Card":
      return buildCard(node, theme)
    case "Stack":
      return buildStack(node, theme)
    case "Table":
      return buildTable(node, theme)
    case "BarChart":
      return buildBarChart(node, theme)
    case "PieChart":
      return buildPieChart(node, theme)
    case "Button":
      return buildButton(node, theme, onAction)
    case "Input":
      return buildInput(node, theme)
    case "Badge":
      return buildBadge(node, theme)
    case "ProgressBar":
      return buildProgressBar(node, theme)
    case "Divider":
      return buildDivider(node, theme)
    case "CodeBlock":
      return buildCodeBlock(node, theme)
    default:
      return {
        kind: "text",
        style: { fg: theme.muted },
        text: `[unknown: ${node.typeName}: ${JSON.stringify(node.props)}]`,
      }
  }
}