"use client"

// Records the short from the start: the 3D frame plus burned-in captions, and the voice track.
// It is real time, so it takes as long as the short itself.
import type { createVoice } from "@/lib/ai-client"
import { audioCtx, bgm } from "@/lib/bgm"
import type { Engine } from "@/lib/engine/engine"

export type Recording = { blob: Blob; ext: "mp4" | "webm"; mime: string; at: number }

const W = 720
const H = 1280
const FONT = '"Black Han Sans", "Noto Sans KR", sans-serif'

export function canRecord() {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!HTMLCanvasElement.prototype.captureStream
}

function pickMime() {
  const list = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]
  return list.find((m) => MediaRecorder.isTypeSupported(m)) || ""
}

function wrap(c: CanvasRenderingContext2D, text: string, max: number) {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ""
  for (const w of words) {
    const next = line ? line + " " + w : w
    if (c.measureText(next).width > max && line) {
      lines.push(line)
      line = w
    } else line = next
  }
  if (line) lines.push(line)
  return lines
}

function drawCaption(c: CanvasRenderingContext2D, st: { text: string; boxed: boolean; popAge: number }) {
  if (!st.text) return
  c.textAlign = "center"
  c.textBaseline = "middle"
  c.lineJoin = "round"
  if (st.boxed) {
    const fs = Math.round(H * 0.045)
    c.font = `${fs}px ${FONT}`
    const lines = wrap(c, st.text, W * 0.8)
    const lh = fs * 1.25
    const boxW = Math.max(...lines.map((l) => c.measureText(l).width)) + fs
    const boxH = lines.length * lh + fs * 0.4
    const y0 = H * 0.85 - boxH
    c.fillStyle = "#ffe14d"
    c.beginPath()
    c.roundRect((W - boxW) / 2, y0, boxW, boxH, 18)
    c.fill()
    c.fillStyle = "#111"
    lines.forEach((l, k) => c.fillText(l, W / 2, y0 + fs * 0.2 + lh * (k + 0.5)))
    return
  }
  // word-by-word: big, white with a thick outline, pops in like the on-screen caption
  const fs = Math.round(H * 0.072)
  c.font = `${fs}px ${FONT}`
  const lines = wrap(c, st.text, W * 0.88)
  const lh = fs * 1.25
  const p = Math.min(1, st.popAge / 0.22)
  const scale = p >= 1 ? 1 : 0.55 + 0.45 * (1 + 1.6 * Math.sin(p * Math.PI) * 0.25) * p
  c.save()
  c.translate(W / 2, H * 0.57)
  c.scale(scale, scale)
  c.lineWidth = fs * 0.34
  c.strokeStyle = "#111"
  c.fillStyle = "#fff"
  lines.forEach((l, k) => {
    const y = (k - (lines.length - 1) / 2) * lh
    c.strokeText(l, 0, y)
    c.fillText(l, 0, y)
  })
  c.restore()
}

export async function recordShort(
  engine: Engine,
  voice: ReturnType<typeof createVoice> | null,
  opts: { sound: boolean; onProgress?: (sec: number, total: number) => void }
): Promise<Recording> {
  const mime = pickMime()
  if (!mime) throw new Error("no_recorder")
  if (opts.sound) {
    await engine.prepareVoices()
    engine.setSound(true)
  }
  const total = engine.totalDuration()

  const canvas = document.createElement("canvas")
  canvas.width = W
  canvas.height = H
  const c = canvas.getContext("2d")!
  const stream = canvas.captureStream(30)
  if (opts.sound) {
    const actx = audioCtx()
    const dest = actx.createMediaStreamDestination()
    voice?.setTap({ ctx: actx, dest })
    bgm.tap(dest)
    dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr))
  }

  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 })
  const parts: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size) parts.push(e.data)
  }

  return new Promise<Recording>((resolve, reject) => {
    const t0 = performance.now()
    let seenLast = false
    let stopped = false
    const last = engine.shots.length - 1
    const stop = () => {
      if (stopped) return
      stopped = true
      clearTimeout(guard)
      engine.setFrameHook(null)
      engine.lock(false)
      rec.stop()
    }
    // whole short + slack, in case the last scene waits on a slow voice
    const guard = setTimeout(stop, (total + 10) * 1000)
    rec.onstop = () => {
      voice?.setTap(null)
      bgm.tap(null)
      bgm.pause()
      engine.pause()
      const type = mime.split(";")[0]
      resolve({ blob: new Blob(parts, { type }), ext: type === "video/mp4" ? "mp4" : "webm", mime: type, at: Date.now() })
    }
    rec.onerror = () => {
      engine.setFrameHook(null)
      engine.lock(false)
      reject(new Error("record_failed"))
    }

    engine.loop(null)
    engine.setFrameHook((gl, st) => {
      c.drawImage(gl, 0, 0, W, H)
      drawCaption(c, st)
      const sec = (performance.now() - t0) / 1000
      // once the last scene has played, any move off it (normally the wrap back to scene 1) is the end
      if (st.cur === last && last > 0) seenLast = true
      else if (seenLast) stop()
      if (last === 0 && sec > total + 0.6) stop()
      opts.onProgress?.(Math.min(total, sec), total)
    })
    rec.start(500)
    engine.play(0)
    engine.lock(true)
    if (opts.sound) bgm.restart()
  })
}
