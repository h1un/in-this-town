import "server-only"

// OpenAI calls for scripts, scene code and voice. Prices in cents, used for the daily limit.
const BASE = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
const MODEL = process.env.OPENAI_MODEL || "gpt-5.4"
const EFFORT = process.env.OPENAI_REASONING || "low"
const TTS_MODEL = process.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts"
const VOICE = process.env.OPENAI_VOICE || "onyx"
const STT_MODEL = "whisper-1" // word timestamps need whisper-1
const TTS_STYLE = "Deadpan, flat, monotone narrator. Slightly fast. No emotion, like a dry meme narrator."

// $2.50 / $15 per 1M tokens → cents per token
const CENTS_IN = 250 / 1e6
const CENTS_OUT = 1500 / 1e6

export class AiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

const key = () => {
  const k = process.env.OPENAI_API_KEY
  if (!k) throw new AiError(503, "ai_not_configured")
  return k
}

async function post(path: string, body: unknown) {
  return fetch(BASE + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${key()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
}

export type ChatResult = { data: unknown; cents: number; tokensIn: number; tokensOut: number }

// image: optional data URL the model also looks at (low detail keeps it cheap)
export async function chatJson(prompt: string, image?: string): Promise<ChatResult> {
  const content = image
    ? [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: image, detail: "low" } },
      ]
    : prompt
  const body: Record<string, unknown> = {
    model: MODEL,
    messages: [{ role: "user", content }],
    response_format: { type: "json_object" },
  }
  if (EFFORT && EFFORT !== "none") body.reasoning_effort = EFFORT
  let r = await post("/chat/completions", body)
  if (r.status === 400 && body.reasoning_effort) {
    const t = await r.text()
    if (!/reasoning/i.test(t)) throw new AiError(400, t.slice(0, 300))
    delete body.reasoning_effort // model without reasoning: retry plain
    r = await post("/chat/completions", body)
  }
  if (!r.ok) throw new AiError(r.status, (await r.text()).slice(0, 300))
  const j = await r.json()
  const u = j.usage || {}
  const tokensIn = u.prompt_tokens || 0
  const tokensOut = u.completion_tokens || 0
  let data: unknown = null
  try {
    data = JSON.parse(j.choices?.[0]?.message?.content || "")
  } catch {
    data = null
  }
  return { data, tokensIn, tokensOut, cents: tokensIn * CENTS_IN + tokensOut * CENTS_OUT }
}

export type VoiceResult = {
  audio: string // base64 mp3
  words: { w: string; s: number; e: number }[]
  heard: string
  duration: number
  cents: number
}

// TTS, then Whisper word timestamps so captions and cuts follow the words actually spoken.
export async function makeVoice(text: string, lang: "en" | "ko"): Promise<VoiceResult> {
  const input = text.slice(0, 400)
  const r = await post("/audio/speech", {
    model: TTS_MODEL,
    voice: VOICE,
    input,
    response_format: "mp3",
    instructions: TTS_STYLE + (lang === "ko" ? " Korean." : " English."),
  })
  if (!r.ok) throw new AiError(r.status, (await r.text()).slice(0, 300))
  const mp3 = Buffer.from(await r.arrayBuffer())
  let words: VoiceResult["words"] = []
  let heard = ""
  let duration = 0
  try {
    const fd = new FormData()
    fd.append("file", new Blob([mp3], { type: "audio/mpeg" }), "line.mp3")
    fd.append("model", STT_MODEL)
    fd.append("response_format", "verbose_json")
    fd.append("timestamp_granularities[]", "word")
    fd.append("language", lang)
    const s = await fetch(BASE + "/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key()}` },
      body: fd,
    })
    if (s.ok) {
      const j = await s.json()
      words = (j.words || []).map((w: { word: string; start: number; end: number }) => ({ w: w.word, s: w.start, e: w.end }))
      heard = j.text || ""
      duration = j.duration || 0
    }
  } catch {
    // captions fall back to estimated timing
  }
  // TTS ≈ $0.015/min of audio, Whisper $0.006/min
  const minutes = Math.max(duration, input.length / 12) / 60
  return { audio: mp3.toString("base64"), words, heard, duration, cents: minutes * 2.1 }
}
