"use client"

// Browser side of the AI routes: anonymous sign-in, script, streamed scenes, and the engine's voice player.
import { createClient } from "@/lib/supabase/client"
import type { MayorStyle } from "@/lib/engine/engine"
import type { Lang } from "@/lib/i18n"

export type AiErrorCode = "signed_out" | "daily_limit" | "budget" | "busy" | "ai_failed" | "offline" | "empty"

export class ClientAiError extends Error {
  constructor(public code: AiErrorCode) {
    super(code)
  }
}

// Visitors don't see a sign-up screen: the first AI call signs them in anonymously.
export async function ensureSession() {
  const supabase = createClient()
  const { data } = await supabase.auth.getSession()
  if (data.session) return
  const { error } = await supabase.auth.signInAnonymously()
  if (error) throw new ClientAiError("signed_out")
}

async function post(path: string, body: unknown) {
  let r: Response
  try {
    r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  } catch {
    throw new ClientAiError("offline")
  }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}))
    throw new ClientAiError((j.error as AiErrorCode) || "ai_failed")
  }
  return r
}

export type Script = { title: string; board: { top: string; big: string }; lines: { say: string; spoken?: string }[] }

export async function writeScript(idea: string, lang: Lang): Promise<Script> {
  await ensureSession()
  return (await post("/api/script", { idea, lang })).json()
}

// photo (data URL) → the mayor's closest blocky look
export async function styleFromPhoto(image: string): Promise<MayorStyle> {
  await ensureSession()
  return (await (await post("/api/style", { image })).json()).style
}

export type SceneMsg = { i: number; shot?: unknown; board?: { top?: string; big?: string } | null; error?: AiErrorCode }

export async function streamScenes(
  body: { lines: string[]; lang: Lang; memo?: string; only?: number; dir?: string },
  onScene: (m: SceneMsg) => void
) {
  await ensureSession()
  const r = await post("/api/scenes", body)
  const reader = r.body!.getReader()
  const dec = new TextDecoder()
  let buf = ""
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let k
    while ((k = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, k)
      buf = buf.slice(k + 1)
      if (line.trim()) onScene(JSON.parse(line))
    }
  }
}

// The engine's voice interface: prepare() fetches once, play() plays only [from, to] (dead air trimmed).
type Prepared = { url: string; words: { w: string; s: number; e: number }[]; heard: string; duration: number }

export type VoiceTap = { ctx: AudioContext; dest: MediaStreamAudioDestinationNode } | null

export function createVoice() {
  let audio: HTMLAudioElement | null = null
  let tap: VoiceTap = null
  return {
    // while recording, voices also go into the recorder's audio track
    setTap(t: VoiceTap) {
      tap = t
    },
    async prepare(text: string, lang: Lang): Promise<Prepared> {
      const j = await (await post("/api/voice", { text, lang })).json()
      const bytes = Uint8Array.from(atob(j.audio), (c) => c.charCodeAt(0))
      return { url: URL.createObjectURL(new Blob([bytes], { type: "audio/mpeg" })), words: j.words || [], heard: j.heard || "", duration: j.duration || 0 }
    },
    play(prep: Prepared, from: number, to: number, rate: number) {
      audio?.pause()
      const a = (audio = new Audio(prep.url))
      const r = rate || 1
      a.preservesPitch = true
      a.playbackRate = r
      if (tap) {
        const src = tap.ctx.createMediaElementSource(a)
        src.connect(tap.dest)
        src.connect(tap.ctx.destination)
      }
      return new Promise<void>((res) => {
        let timer: ReturnType<typeof setTimeout> | undefined
        const done = () => {
          clearTimeout(timer)
          if (to) a.pause()
          res()
        }
        a.onended = done
        a.onerror = done
        a.addEventListener(
          "loadedmetadata",
          () => {
            try {
              a.currentTime = from || 0
            } catch {}
            a.playbackRate = r
            a.play().then(() => {
              if (to) timer = setTimeout(done, (Math.max(0, to - (from || 0)) / r) * 1000)
            }, done)
          },
          { once: true }
        )
      })
    },
    stop() {
      audio?.pause()
    },
  }
}
