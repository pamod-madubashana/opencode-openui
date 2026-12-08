import type { JSX } from "@opentui/solid"
import type { ElementNode } from "@openuidev/lang-core"
import { buildLayout, type LayoutNode, type ThemeColors } from "./layout"

export type RenderOpenUIProps = {
  root: ElementNode | null
  meta?: {
    incomplete: boolean
    unresolved: string[]
    orphaned: string[]
    statementCount: number
    errors: Array<{ code: string; message: string; severity?: string }>
  }
  theme: ThemeColors
}

function mapLayout(node: LayoutNode, onAction?: (action: unknown) => void): JSX.Element {
  switch (node.kind) {
    case "box": {
      const style: Record<string, unknown> = {}
      if (node.style.flexDirection) style.flexDirection = node.style.flexDirection
      if (node.style.gap !== undefined) style.gap = node.style.gap
      if (node.style.width !== undefined) style.width = node.style.width
      if (node.style.border) style.border = true
      if (node.style.borderColor) style.borderColor = node.style.borderColor
      if (node.style.padding !== undefined) style.padding = node.style.padding
      if (node.style.margin !== undefined) style.margin = node.style.margin
      if (node.style.alignItems) style.alignItems = node.style.alignItems
      if (node.style.justifyContent) style.justifyContent = node.style.justifyContent

      return (
        <box style={style}>
          {node.children.map((child, i) => mapLayout(child, onAction))}
        </box>
      )
    }
    case "text": {
      const style: Record<string, unknown> = {}
      if (node.style.fg) style.fg = node.style.fg
      if (node.style.bg) style.bg = node.style.bg
      if (node.style.width !== undefined) style.width = node.style.width
      if (node.style.padding !== undefined) style.padding = node.style.padding
      if (node.style.margin !== undefined) style.margin = node.style.margin
      if (node.style.textAlign) style.textAlign = node.style.textAlign

      return <text style={style}>{node.text}</text>
    }
    case "scrollbox": {
      const style: Record<string, unknown> = {}
      if (node.style.flexDirection) style.flexDirection = node.style.flexDirection
      if (node.style.gap !== undefined) style.gap = node.style.gap
      if (node.style.padding !== undefined) style.padding = node.style.padding

      return (
        <scrollbox style={style}>
          {node.children.map((child, i) => mapLayout(child, onAction))}
        </scrollbox>
      )
    }
    case "code": {
      const style: Record<string, unknown> = {}
      if (node.style.fg) style.fg = node.style.fg
      if (node.style.bg) style.bg = node.style.bg
      if (node.style.padding !== undefined) style.padding = node.style.padding
      if (node.style.fontFamily) style.fontFamily = node.style.fontFamily

      return (
        <box style={style}>
          <text>{node.text}</text>
        </box>
      )
    }
  }
}

export function RenderOpenUI({ root, theme }: RenderOpenUIProps): JSX.Element {
  if (!root) {
    return (
      <scrollbox>
        <text style={{ fg: "#888888" }}>(empty)</text>
      </scrollbox>
    )
  }

  const layout = buildLayout(root, theme)
  return <scrollbox>{mapLayout(layout)}</scrollbox>
}