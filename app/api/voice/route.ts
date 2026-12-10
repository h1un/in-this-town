import { makeVoice, type VoiceResult } from "@/lib/ai/openai"
import { addUsage, checkLimit, errorResponse, requireUser } from "@/lib/ai/guard"

// Text → mp3 (base64) + word timestamps. Identical lines (like the sample short) are cached in memory.
const cache = new Map<string, Omit<VoiceResult, "cents">>()

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}))
    const text = String(body.text || "").trim().slice(0, 400)
    const lang = body.lang === "ko" ? "ko" : "en"
    if (!text) return Response.json({ error: "empty" }, { status: 400 })
    const key = lang + "|" + text
    const hit = cache.get(key)
    if (hit) return Response.json(hit)

    const { id, supabase } = await requireUser()
    await checkLimit(id, supabase)
    const { cents, ...voice } = await makeVoice(text, lang)
    await addUsage(id, cents)
    if (cache.size > 300) cache.delete(cache.keys().next().value!)
    cache.set(key, voice)
    return Response.json(voice)
  } catch (e) {
    return errorResponse(e)
  }
}
