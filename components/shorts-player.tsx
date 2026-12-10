"use client"

import { useEffect, useRef, useState } from "react"

import { createVoice, ensureSession } from "@/lib/ai-client"
import type { Engine } from "@/lib/engine/engine"
import type { Shot } from "@/lib/engine/samples"
import { bgm } from "@/lib/bgm"
import { useLang } from "@/lib/i18n"
import { canRecord, recordShort, type Recording } from "@/lib/recorder"
import { Button } from "@/components/ui/button"

type Props = {
  // what to load when the engine (re)starts; later changes go through the engine handle
  initial: { shots: Shot[]; board?: [string, string] }
  badge?: string
  onEngine?: (engine: Engine | null) => void
  onShot?: (i: number) => void
  onRecorded?: (rec: Recording) => void
}

// 9:16 stage that plays shots with the three.js engine.
export function ShortsPlayer({
  initial,
  badge,
  onEngine,
  onShot,
  onRecorded,
}: Props) {
  const { lang, t } = useLang()
  const stageRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const barsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const voiceRef = useRef<ReturnType<typeof createVoice> | null>(null)
  const [recording, setRecording] = useState<{
    sec: number
    total: number
  } | null>(null)
  const [recError, setRecError] = useState("")
  const latest = useRef({ initial, onEngine, onShot })
  const [playing, setPlaying] = useState(true)
  const [boxed, setBoxed] = useState(false)
  // sound is on by default; browsers only allow audio after the first tap or key, so it starts then
  const [sound, setSound] = useState(true)
  const soundRef = useRef(sound)
  const playingRef = useRef(true)
  const gestured = useRef(false)
  const [current, setCurrent] = useState(0)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    latest.current = { initial, onEngine, onShot }
  })

  // Signs and name tags depend on the language, so a new language builds a new engine.
  useEffect(() => {
    let alive = true
    import("@/lib/engine/engine")
      .then(({ createEngine }) => {
        if (!alive || !stageRef.current || !subRef.current || !barsRef.current)
          return
        const engine = createEngine({
          stage: stageRef.current,
          subEl: subRef.current,
          barsEl: barsRef.current,
          lang,
          voice: (voiceRef.current = createVoice()),
          on: (type, arg) => {
            if (type !== "shot") return
            setCurrent(arg as number)
            latest.current.onShot?.(arg as number)
          },
        })
        engineRef.current = engine
        const { initial, onEngine } = latest.current
        if (initial.board) engine.setBoard(initial.board[0], initial.board[1])
        engine.setShots(initial.shots.map((s) => ({ ...s })))
        setPlaying(true)
        // a language switch builds a new engine: keep the sound on if it already was
        if (gestured.current && soundRef.current) engine.setSound(true)
        onEngine?.(engine)
      })
      .catch(() => setFailed(true))
    return () => {
      alive = false
      bgm.pause()
      latest.current.onEngine?.(null)
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [lang])

  useEffect(() => {
    soundRef.current = sound
    playingRef.current = playing
  }, [sound, playing])

  useEffect(() => {
    const start = async () => {
      window.removeEventListener("pointerdown", start)
      window.removeEventListener("keydown", start)
      gestured.current = true
      if (!soundRef.current) return
      await ensureSession().catch(() => {})
      if (!soundRef.current) return
      engineRef.current?.setSound(true)
      if (playingRef.current) bgm.resume()
    }
    window.addEventListener("pointerdown", start)
    window.addEventListener("keydown", start)
    return () => {
      window.removeEventListener("pointerdown", start)
      window.removeEventListener("keydown", start)
    }
  }, [])

  const playAll = () => {
    engineRef.current?.play(0)
    setPlaying(true)
    if (sound) bgm.restart()
  }
  const togglePause = () => {
    const e = engineRef.current
    if (!e) return
    if (playing) {
      e.pause()
      bgm.pause()
    } else {
      e.play()
      if (sound) bgm.resume()
    }
    setPlaying(!playing)
  }
  const exportVideo = async () => {
    const e = engineRef.current
    if (!e || recording) return
    setRecError("")
    if (!canRecord()) {
      setRecError(t.ex.noRecorder)
      return
    }
    setRecording({ sec: 0, total: Math.round(e.totalDuration()) })
    try {
      await ensureSession().catch(() => {})
      const rec = await recordShort(e, voiceRef.current, {
        sound: true,
        onProgress: (sec, total) =>
          setRecording({ sec: Math.floor(sec), total: Math.round(total) }),
      })
      e.setSound(true)
      setSound(true)
      setPlaying(false)
      onRecorded?.(rec)
    } catch {
      setRecError(t.ex.noRecorder)
    } finally {
      setRecording(null)
    }
  }
  const toggleCaptions = () => {
    engineRef.current?.setBoxed(!boxed)
    setBoxed(!boxed)
  }
  const toggleSound = async () => {
    const e = engineRef.current
    if (!e) return
    if (sound) {
      e.setSound(false)
      setSound(false)
      bgm.pause()
      return
    }
    setSound(true)
    if (playing) bgm.resume()
    await ensureSession().catch(() => {})
    e.setSound(true)
  }

  return (
    <section
      className="flex flex-col items-center gap-3"
      aria-label={t.stageLabel}
    >
      <div ref={stageRef} className="itt-stage">
        <div ref={barsRef} className="itt-bars" aria-hidden="true" />
        {badge && <span className="itt-badge">{badge}</span>}
        <div ref={subRef} className="itt-sub" aria-live="polite" />
        {failed && <div className="itt-fail">{t.loadFail}</div>}
      </div>
      <p className="sr-only" aria-live="polite">
        {t.scene(current + 1)}
      </p>
      <div className="flex max-w-sm flex-wrap justify-center gap-1.5">
        <Button
          size="sm"
          variant="outline"
          onClick={playAll}
          disabled={!!recording}
        >
          {t.playAll}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={togglePause}
          aria-pressed={!playing}
          disabled={!!recording}
        >
          {playing ? t.pause : t.resume}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={toggleSound}
          aria-pressed={sound}
          disabled={!!recording}
        >
          {sound ? t.soundOff : t.soundOn}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={toggleCaptions}
          aria-pressed={boxed}
        >
          {boxed ? t.captionsLine : t.captionsWord}
        </Button>
      </div>
      {onRecorded && (
        <div className="flex w-full max-w-xs flex-col items-center gap-1">
          <Button
            className="h-11 w-full"
            onClick={exportVideo}
            disabled={!!recording}
          >
            {recording
              ? t.ex.recording(recording.sec, recording.total)
              : t.ex.export}
          </Button>
          {recording && (
            <p className="text-xs text-muted-foreground">{t.ex.recordNote}</p>
          )}
          {recError && <p className="text-xs text-destructive">{recError}</p>}
        </div>
      )}
      <p className="max-w-xs text-center text-xs text-muted-foreground">
        {t.stageHint}
      </p>
    </section>
  )
}
