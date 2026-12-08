import { z } from "zod"

export const VIZ_VERSION = 1

const textData = z.object({
  text: z.string().max(200_000),
})

const markdownData = z.object({
  markdown: z.string().max(200_000),
})

const tableData = z.object({
  columns: z.array(z.string().max(200)).min(1).max(64),
  rows: z.array(z.array(z.string().max(2_000)).max(64)).max(5_000),
})

const barsData = z.object({
  bars: z
    .array(
      z.object({
        label: z.string().max(200),
        value: z.number().finite(),
        color: z.string().max(64).optional(),
      }),
    )
    .min(1)
    .max(500),
})

const openuiData = z.object({
  root: z.unknown(),
  meta: z.object({
    incomplete: z.boolean(),
    unresolved: z.array(z.string()),
    orphaned: z.array(z.string()),
    statementCount: z.number().int().nonnegative(),
    errors: z.array(
      z.object({
        code: z.string(),
        message: z.string(),
        severity: z.string().optional(),
      }),
    ),
  }),
})

export const vizPayloadSchema = z.discriminatedUnion("kind", [
  z.object({
    version: z.literal(VIZ_VERSION),
    id: z.string().min(1).max(128),
    kind: z.literal("text"),
    title: z.string().max(200).optional(),
    data: textData,
  }),
  z.object({
    version: z.literal(VIZ_VERSION),
    id: z.string().min(1).max(128),
    kind: z.literal("markdown"),
    title: z.string().max(200).optional(),
    data: markdownData,
  }),
  z.object({
    version: z.literal(VIZ_VERSION),
    id: z.string().min(1).max(128),
    kind: z.literal("table"),
    title: z.string().max(200).optional(),
    data: tableData,
  }),
  z.object({
    version: z.literal(VIZ_VERSION),
    id: z.string().min(1).max(128),
    kind: z.literal("bars"),
    title: z.string().max(200).optional(),
    data: barsData,
  }),
  z.object({
    version: z.literal(VIZ_VERSION),
    id: z.string().min(1).max(128),
    kind: z.literal("openui"),
    title: z.string().max(200).optional(),
    data: openuiData,
  }),
])

export type VizPayload = z.infer<typeof vizPayloadSchema>
export type VizKind = VizPayload["kind"]

export type ServerVizEntry = VizPayload & {
  sessionID?: string
  time: number
}

export function parseViz(input: unknown): VizPayload | undefined {
  const parsed = vizPayloadSchema.safeParse(input)
  return parsed.success ? parsed.data : undefined
}
