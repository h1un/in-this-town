import { chatJson } from "@/lib/ai/openai"
import { addUsage, checkLimit, errorResponse, requireUser } from "@/lib/ai/guard"

// Photo → the closest blocky look for the mayor (colors, hair, hat, outfit). Only values the engine knows.
const PROMPT = `Look at the main person in this photo and pick the closest look for a blocky toy character.
Return JSON only:
{"skin":"#rrggbb","hair":"#rrggbb","hairStyle":"short|bob|curly|long|bald","shirt":"#rrggbb","pants":"#rrggbb","shoes":"#rrggbb","hat":"none|cap|crown","capColor":"#rrggbb","outfit":"hoodie|suit"}
- Colors: the person's real skin, hair and clothing colors as 6-digit hex. Make them a little brighter and toy-like.
- hairStyle: short (short hair), bob (chin length), curly, long (past the shoulders), bald.
- hat: cap only if they wear a cap or hat, crown only if they wear a crown, otherwise none.
- outfit: suit for a suit or blazer, otherwise hoodie.
- If there is no person, use a friendly default look.`

const HEX = /^#[0-9a-f]{6}$/i

export async function POST(req: Request) {
  try {
    const { id, supabase } = await requireUser()
    await checkLimit(id, supabase)
    const body = await req.json().catch(() => ({}))
    const image = String(body.image || "")
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(image) || image.length > 400_000) {
      return Response.json({ error: "empty" }, { status: 400 })
    }
    const out = await chatJson(PROMPT, image)
    await addUsage(id, out.cents)
    const d = (out.data || {}) as Record<string, unknown>
    const style: Record<string, string> = {}
    for (const k of ["skin", "hair", "shirt", "pants", "shoes", "capColor"]) if (HEX.test(String(d[k] || ""))) style[k] = String(d[k])
    const pick = (k: string, ok: string[]) => {
      if (ok.includes(String(d[k]))) style[k] = String(d[k])
    }
    pick("hairStyle", ["short", "bob", "curly", "long", "bald"])
    pick("hat", ["none", "cap", "crown"])
    pick("outfit", ["hoodie", "suit"])
    if (!Object.keys(style).length) return Response.json({ error: "ai_failed" }, { status: 502 })
    return Response.json({ style })
  } catch (e) {
    return errorResponse(e)
  }
}
