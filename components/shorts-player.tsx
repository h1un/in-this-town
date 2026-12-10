"use client"

import { useEffect, useRef, useState } from "react"

import { createVoice, ensureSession } from "@/lib/ai-client"
import type { Engine } from "@/lib/engine/engine"
import type { Shot } from "@/lib/engine/samples"
import { useLang } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

type Props = {
  // what to load when the engine (re)starts; later changes go through the engine handle
  initial: { shots: Shot[]; board?: [string, string] }
  badge?: string
  onEngine?: (engine: Engine | null) => void
  onShot?: (i: number) => void
}

// 9:16 stage that plays shots with the three.js engine.
export function ShortsPlayer({ initial, badge, onEngine, onShot }: Props) {
  const { lang, t } = useLang()
  const stageRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const barsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const latest = useRef({ initial, onEngine, onShot })
  const [playing, setPlaying] = useState(true)
  const [boxed, setBoxed] = useState(false)
  const [sound, setSound] = useState(false)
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
        if (!alive || !stageRef.current || !subRef.current || !barsRef.current) return
        const engine = createEngine({
          stage: stageRef.current,
          subEl: subRef.current,
          barsEl: barsRef.current,
          lang,
          voice: createVoice(),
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
        setSound(false)
        onEngine?.(engine)
      })
      .catch(() => setFailed(true))
    return () => {
      alive = false
      latest.current.onEngine?.(null)
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [lang])

  const playAll = () => {
    engineRef.current?.play(0)
    setPlaying(true)
  }
  const togglePause = () => {
    const e = engineRef.current
    if (!e) return
    if (playing) e.pause()
    else e.play()
    setPlaying(!playing)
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
      return
    }
    setSound(true)
    await ensureSession().catch(() => {})
    e.setSound(true)
  }

  return (
    <section className="flex flex-col items-center gap-3" aria-label={t.stageLabel}>
      <div ref={stageRef} className="itt-stage">
        <div ref={barsRef} className="itt-bars" aria-hidden="true" />
        {badge && <span className="itt-badge">{badge}</span>}
        <div ref={subRef} className="itt-sub" aria-live="polite" />
        {failed && <div className="itt-fail">{t.loadFail}</div>}
      </div>
      <p className="sr-only" aria-live="polite">
        {t.scene(current + 1)}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={playAll}>{t.playAll}</Button>
        <Button variant="outline" onClick={togglePause} aria-pressed={!playing}>
          {playing ? t.pause : t.resume}
        </Button>
        <Button variant="outline" onClick={toggleSound} aria-pressed={sound}>
          {sound ? t.soundOff : t.soundOn}
        </Button>
        <Button variant="outline" onClick={toggleCaptions} aria-pressed={boxed}>
          {boxed ? t.captionsLine : t.captionsWord}
        </Button>
      </div>
      <p className="max-w-sm text-center text-sm text-muted-foreground">{t.stageHint}</p>
    </section>
  )
}
