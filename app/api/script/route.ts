import { chatJson } from "@/lib/ai/openai"
import { addUsage, checkLimit, errorResponse, requireUser } from "@/lib/ai/guard"
import { writerPrompt, type Lang } from "@/lib/ai/prompts"

type Line = { say: string; spoken?: string }

// One-line idea → title, billboard text and script lines.
export async function POST(req: Request) {
  try {
    const { id, supabase } = await requireUser()
    await checkLimit(id, supabase)
    const body = await req.json().catch(() => ({}))
    const idea = String(body.idea || "").trim().slice(0, 200)
    const lang: Lang = body.lang === "ko" ? "ko" : "en"
    if (!idea) return Response.json({ error: "empty" }, { status: 400 })

    const out = await chatJson(writerPrompt(idea, lang))
    await addUsage(id, out.cents)
    const d = (out.data || {}) as { title?: unknown; board?: { top?: unknown; big?: unknown }; lines?: unknown[] }
    const lines: Line[] = (Array.isArray(d.lines) ? d.lines : [])
      .map((l) => (typeof l === "string" ? { say: l } : (l as Line)))
      .filter((l) => l && typeof l.say === "string" && l.say.trim())
      .slice(0, 10)
      .map((l) => ({ say: l.say.trim().slice(0, 80), spoken: typeof l.spoken === "string" ? l.spoken.trim().slice(0, 120) : undefined }))
    if (!lines.length) return Response.json({ error: "ai_failed" }, { status: 502 })
    return Response.json({
      title: typeof d.title === "string" ? d.title.slice(0, 80) : lines[0].say,
      board: { top: String(d.board?.top || "").slice(0, 14), big: String(d.board?.big || "").slice(0, 14) },
      lines,
    })
  } catch (e) {
    return errorResponse(e)
  }
}
