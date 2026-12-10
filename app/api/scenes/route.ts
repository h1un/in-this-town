import { chatJson } from "@/lib/ai/openai"
import { addUsage, checkLimit, errorResponse, requireUser } from "@/lib/ai/guard"
import { directorPrompt, type Lang } from "@/lib/ai/prompts"

// Script lines → scene code, one model call per line, all at once.
// Streams NDJSON: each line {i, shot, board} (or {i, error}) as soon as that scene is done.
// With `only`, remakes a single scene (optionally from the user's written direction).
export async function POST(req: Request) {
  let user: Awaited<ReturnType<typeof requireUser>>
  try {
    user = await requireUser()
    await checkLimit(user.id, user.supabase)
  } catch (e) {
    return errorResponse(e)
  }
  const body = await req.json().catch(() => ({}))
  const lines: string[] = (Array.isArray(body.lines) ? body.lines : []).map((l: unknown) => String(l || "").trim().slice(0, 80)).filter(Boolean).slice(0, 12)
  if (!lines.length) return Response.json({ error: "empty" }, { status: 400 })
  const lang: Lang = body.lang === "ko" ? "ko" : "en"
  const memo = typeof body.memo === "string" ? body.memo : ""
  const only = Number.isInteger(body.only) && body.only >= 0 && body.only < lines.length ? (body.only as number) : null
  const dir = typeof body.dir === "string" ? body.dir.trim() : ""
  const targets = only == null ? lines.map((_, i) => i) : [only]

  const enc = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"))
      await Promise.all(
        targets.map(async (i) => {
          try {
            const out = await chatJson(directorPrompt({ lines, i, lang, memo, dir, redo: only != null }))
            await addUsage(user.id, out.cents)
            const d = (out.data || {}) as { shots?: unknown[]; board?: unknown }
            const shot = Array.isArray(d.shots) ? d.shots[0] : null
            if (!shot) send({ i, error: "ai_failed" })
            else send({ i, shot, board: d.board || null })
          } catch (e) {
            send({ i, error: (e as { status?: number })?.status === 429 ? "busy" : "ai_failed" })
          }
        })
      )
      controller.close()
    },
  })
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache" } })
}
