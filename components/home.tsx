"use client"

import Link from "next/link"
import { useCallback, useMemo, useRef, useState } from "react"

import { ClientAiError, streamScenes, writeScript } from "@/lib/ai-client"
import type { Engine } from "@/lib/engine/engine"
import { sampleShort, type Shot } from "@/lib/engine/samples"
import { useLang } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LangSwitch } from "@/components/lang-switch"
import { ShortsPlayer } from "@/components/shorts-player"

type SceneState = "rule" | "pending" | "ai" | "fail"
type Short = { title: string; board: [string, string]; shots: Shot[]; states: SceneState[] }

const secondsSince = (t0: number) => Math.round((Date.now() - t0) / 1000)

export function Home() {
  const { lang, t } = useLang()
  const sample = useMemo(() => sampleShort(lang), [lang])
  const [mine, setMine] = useState<Short | null>(null)
  const [idea, setIdea] = useState("")
  const [script, setScript] = useState("")
  const [memo, setMemo] = useState("")
  const [busy, setBusy] = useState<"" | "writing" | "building">("")
  const [msg, setMsg] = useState("")
  const [current, setCurrent] = useState(0)
  const engineRef = useRef<Engine | null>(null)
  const spokenRef = useRef(new Map<string, string>())

  const onEngine = useCallback((e: Engine | null) => {
    engineRef.current = e
  }, [])

  const short = mine || { ...sample, states: sample.shots.map((): SceneState => "ai") }

  const errorText = (e: unknown) => t.errors[e instanceof ClientAiError ? e.code : "ai_failed"]

  // Plays a new short right away with word-rule staging; AI scenes replace it as they arrive.
  const loadRuleShots = (lines: string[], board: [string, string], title: string, state: SceneState) => {
    const engine = engineRef.current
    if (!engine) return null
    const shots = engine.scriptToShots(lines.join("\n")).map((s) => ({ ...s, spoken: spokenRef.current.get(s.say) }))
    engine.setBoard(board[0], board[1])
    engine.setShots(shots)
    const next: Short = { title, board, shots, states: shots.map(() => state) }
    setMine(next)
    return next
  }

  const onWrite = async () => {
    const text = idea.trim()
    if (!text) {
      setMsg(t.needIdea)
      return
    }
    if (busy) return
    setBusy("writing")
    const t0 = Date.now()
    const tick = setInterval(() => setMsg(t.writing(secondsSince(t0))), 300)
    try {
      const res = await writeScript(text, lang)
      res.lines.forEach((l) => {
        if (l.spoken && l.spoken !== l.say) spokenRef.current.set(l.say, l.spoken)
      })
      const lines = res.lines.map((l) => l.say)
      setScript(lines.join("\n"))
      loadRuleShots(lines, [res.board.top, res.board.big], res.title, "rule")
      setMsg(t.wrote(lines.length, secondsSince(t0)))
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      clearInterval(tick)
      setBusy("")
    }
  }

  const onBuild = async () => {
    const lines = script
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 12)
    if (!lines.length) {
      setMsg(t.needScript)
      return
    }
    if (busy) return
    const base = loadRuleShots(lines, mine?.board || sample.board, mine?.title || lines[0], "pending")
    if (!base) return
    setBusy("building")
    const t0 = Date.now()
    let done = 0
    let bad = 0
    const tick = setInterval(() => setMsg(t.building(done, lines.length, secondsSince(t0))), 300)
    try {
      await streamScenes({ lines, lang, memo }, (m) => {
        done++
        const engine = engineRef.current
        if (!engine) return
        if (m.board && (m.board.top || m.board.big)) engine.setBoard(m.board.top, m.board.big)
        const fb = base.shots[m.i]
        if (!fb) return
        const shot = m.shot ? engine.shotFromAi(m.shot, fb.say, fb, fb) : null
        if (!shot) bad++
        else engine.replaceShot(m.i, shot)
        setMine((prev) => {
          if (!prev) return prev
          const shots = prev.shots.slice()
          const states = prev.states.slice()
          if (shot) shots[m.i] = shot
          states[m.i] = shot ? "ai" : "fail"
          return { ...prev, shots, states }
        })
      })
      setMsg(t.built(lines.length, secondsSince(t0), bad))
    } catch (e) {
      setMine((prev) => prev && { ...prev, states: prev.states.map((s) => (s === "pending" ? "rule" : s)) })
      setMsg(errorText(e))
    } finally {
      clearInterval(tick)
      setBusy("")
    }
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col gap-6 px-4 py-6">
      <header className="flex items-center justify-between gap-4">
        <span className="font-heading text-lg font-semibold">{t.appName}</span>
        <div className="flex items-center gap-3">
          <LangSwitch />
          <Link href="/auth/login" className="text-sm underline-offset-4 hover:underline">
            {t.signIn}
          </Link>
        </div>
      </header>
      <p className="text-balance text-muted-foreground">{t.tagline}</p>

      <main className="grid items-start gap-8 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="md:sticky md:top-4">
          <ShortsPlayer
            initial={{ shots: short.shots, board: short.board }}
            badge={mine ? undefined : t.sample}
            onEngine={onEngine}
            onShot={setCurrent}
          />
        </div>

        <section className="flex flex-col gap-5 rounded-2xl border bg-card p-5" aria-label={t.ideaLabel}>
          <div className="flex flex-col gap-2">
            <label htmlFor="idea" className="font-semibold">
              {t.ideaLabel}
            </label>
            <p className="text-sm text-muted-foreground">{t.ideaHint}</p>
            <div className="flex flex-wrap gap-2">
              <Input
                id="idea"
                value={idea}
                maxLength={120}
                placeholder={t.ideaPlaceholder}
                autoComplete="off"
                className="h-11 min-w-56 flex-1"
                onChange={(e) => setIdea(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) onWrite()
                }}
              />
              <Button className="h-11" onClick={onWrite} disabled={!!busy}>
                {t.writeScript}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {t.ideaChips.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="min-h-9 rounded-full border border-dashed px-3 text-sm hover:border-foreground"
                  onClick={() => setIdea(t.ideaPrefix + c)}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="script" className="font-semibold">
              {t.scriptLabel}
            </label>
            <p className="text-sm text-muted-foreground">{t.scriptHint}</p>
            <textarea
              id="script"
              value={script}
              spellCheck={false}
              rows={7}
              className="rounded-xl border bg-background px-3 py-2 leading-relaxed"
              onChange={(e) => setScript(e.target.value)}
            />
            <label htmlFor="memo" className="mt-2 text-sm font-semibold">
              {t.memoLabel}
            </label>
            <textarea
              id="memo"
              value={memo}
              rows={2}
              maxLength={400}
              placeholder={t.memoPlaceholder}
              className="rounded-xl border bg-background px-3 py-2 text-sm"
              onChange={(e) => setMemo(e.target.value)}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button className="h-11" onClick={onBuild} disabled={!!busy}>
                {t.makeScenes}
              </Button>
              <p className="text-sm text-muted-foreground" role="status">
                {msg}
              </p>
            </div>
          </div>

          {mine && (
            <ol className="flex flex-col gap-2">
              {mine.shots.map((s, i) => (
                <li
                  key={i}
                  className="grid grid-cols-[2rem_minmax(0,1fr)] items-center gap-3 rounded-xl border p-2 data-[on=true]:border-primary"
                  data-on={i === current}
                >
                  <span className="grid size-8 place-items-center rounded-lg bg-muted text-sm font-bold">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block truncate">{s.say}</span>
                    <span className="block text-xs text-muted-foreground">{t.sceneState[mine.states[i]]}</span>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </main>
    </div>
  )
}
