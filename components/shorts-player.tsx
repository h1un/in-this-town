"use client"

import { useEffect, useRef, useState } from "react"

import type { Engine } from "@/lib/engine/engine"
import type { Shot } from "@/lib/engine/samples"
import { useLang } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

type Props = {
  shots: Shot[]
  board?: [string, string]
  badge?: string
}

// 9:16 stage that plays a list of shots with the three.js engine.
export function ShortsPlayer({ shots, board, badge }: Props) {
  const { lang, t } = useLang()
  const stageRef = useRef<HTMLDivElement>(null)
  const subRef = useRef<HTMLDivElement>(null)
  const barsRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<Engine | null>(null)
  const [playing, setPlaying] = useState(true)
  const [boxed, setBoxed] = useState(false)
  const [current, setCurrent] = useState(0)
  const [failed, setFailed] = useState(false)

  // The world's signs and name tags depend on the language, so a new language builds a new engine.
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
          on: (type, arg) => {
            if (type === "shot") setCurrent(arg as number)
          },
        })
        engineRef.current = engine
        if (board) engine.setBoard(board[0], board[1])
        engine.setShots(shots.map((s) => ({ ...s })))
        setPlaying(true)
      })
      .catch(() => setFailed(true))
    return () => {
      alive = false
      engineRef.current?.dispose()
      engineRef.current = null
    }
  }, [lang, shots, board])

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
        <Button variant="outline" onClick={toggleCaptions} aria-pressed={boxed}>
          {boxed ? t.captionsLine : t.captionsWord}
        </Button>
      </div>
      <p className="max-w-sm text-center text-sm text-muted-foreground">{t.stageHint}</p>
    </section>
  )
}
