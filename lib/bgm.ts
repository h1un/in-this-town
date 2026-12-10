"use client"

// Background music: one looping track at a steady, low volume, under the narration.
// It shares one AudioContext with the recorder so it can be mixed into exported videos.

const SRC = "/bgm/village.m4a"
const VOLUME = 0.22

let ctx: AudioContext | null = null
let el: HTMLAudioElement | null = null
let gain: GainNode | null = null

export function audioCtx() {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === "suspended") ctx.resume().catch(() => {})
  return ctx
}

function track() {
  if (!el) {
    const c = audioCtx()
    el = new Audio(SRC)
    el.loop = true
    el.preload = "auto"
    gain = c.createGain()
    gain.gain.value = VOLUME
    c.createMediaElementSource(el).connect(gain)
    gain.connect(c.destination)
  }
  return el
}

export const bgm = {
  // from the top (start of the short)
  restart() {
    const a = track()
    a.currentTime = 0
    a.play().catch(() => {})
  },
  resume() {
    track()
      .play()
      .catch(() => {})
  },
  pause() {
    el?.pause()
  },
  // while recording, the music also goes into the recorder's audio track
  tap(dest: MediaStreamAudioDestinationNode | null) {
    track()
    if (!gain) return
    if (dest) gain.connect(dest)
    else {
      gain.disconnect()
      gain.connect(audioCtx().destination)
    }
  },
}
