"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"

import {
  ClientAiError,
  streamScenes,
  styleFromPhoto,
  writeScript,
} from "@/lib/ai-client"
import {
  textFields,
  undo as undoShot,
  withHist,
  writeField,
  type EditShot,
} from "@/lib/editor"
import type { Engine, MayorStyle } from "@/lib/engine/engine"
import { sampleShort } from "@/lib/engine/samples"
import { useLang } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { LangSwitch } from "@/components/lang-switch"
import {
  SceneList,
  type SceneActions,
  type SceneState,
} from "@/components/scene-list"
import { ShortsPlayer } from "@/components/shorts-player"
import { Toast, useToast } from "@/components/toast"
import { ExportPanel, type PublishState } from "@/components/export-panel"
import {
  BoardPhotoPicker,
  photoData,
  type BoardPhoto,
  type LookState,
} from "@/components/board-photo"
import { publishShort } from "@/lib/publish"
import type { Recording } from "@/lib/recorder"

type Short = {
  title: string
  board: [string, string]
  shots: EditShot[]
  states: SceneState[]
}

const secondsSince = (t0: number) => Math.round((Date.now() - t0) / 1000)
const linesOf = (shots: EditShot[]) => shots.map((s) => s.say)

export function Home() {
  const { lang, t } = useLang()
  const sample = useMemo(() => sampleShort(lang), [lang])
  const [mine, setMine] = useState<Short | null>(null)
  const [idea, setIdea] = useState("")
  // null until the user writes or edits a script: then the box shows the sample short's lines
  const [scriptText, setScript] = useState<string | null>(null)
  const [memo, setMemo] = useState("")
  const [busy, setBusy] = useState<"" | "writing" | "building" | "remaking">("")
  const [msg, setMsg] = useState("")
  const [current, setCurrent] = useState(0)
  const [open, setOpen] = useState(-1)
  const engineRef = useRef<Engine | null>(null)
  const spokenRef = useRef(new Map<string, string>())
  const { toast, show, hide } = useToast()
  const [rec, setRec] = useState<Recording | null>(null)
  const [pub, setPub] = useState<PublishState>("publishing")
  const [photo, setPhoto] = useState<BoardPhoto | null>(null)
  const photoRef = useRef<BoardPhoto | null>(null)
  const [look, setLook] = useState(false)
  const [lookState, setLookState] = useState<LookState>("off")
  const styleRef = useRef<MayorStyle | null>(null)
  const lookRun = useRef(0)

  const openRef = useRef(open)
  useEffect(() => {
    openRef.current = open
  }, [open])
  // a new engine (language change) keeps looping the open scene
  const onEngine = useCallback((e: Engine | null) => {
    engineRef.current = e
    if (e && photoRef.current) e.setBoardPhoto(photoRef.current.canvas)
    if (e && styleRef.current) e.setMayorStyle(styleRef.current)
    if (e && openRef.current >= 0) {
      e.loop(openRef.current)
      e.play(openRef.current)
    }
  }, [])

  const short: Short = mine || {
    ...sample,
    shots: sample.shots,
    states: sample.shots.map((x): SceneState => (x.code ? "ai" : "rule")),
  }

  const script = scriptText ?? linesOf(short.shots).join("\n")

  const errorText = (e: unknown) =>
    t.errors[e instanceof ClientAiError ? e.code : "ai_failed"]

  // the mayor's look from the photo (AI), or back to the default; a newer call wins
  const setStyle = (st: MayorStyle | null) => {
    styleRef.current = st
    engineRef.current?.setMayorStyle(st)
  }
  const applyLook = async (p: BoardPhoto | null) => {
    const run = ++lookRun.current
    if (!p) {
      setStyle(null)
      setLookState("off")
      return
    }
    setLookState("working")
    try {
      const st = await styleFromPhoto(photoData(p))
      if (run !== lookRun.current) return
      setStyle(st)
      setLookState("done")
    } catch (e) {
      if (run !== lookRun.current) return
      setStyle(null)
      setLookState("failed")
      if (e instanceof ClientAiError && e.code !== "ai_failed")
        show(errorText(e))
    }
  }

  // ---------- whole-short steps ----------
  // Plays a new short right away with word-rule staging; AI scenes replace it as they arrive.
  const loadRuleShots = (
    lines: string[],
    board: [string, string],
    title: string,
    state: SceneState
  ) => {
    const engine = engineRef.current
    if (!engine) return null
    const shots: EditShot[] = engine
      .scriptToShots(lines.join("\n"))
      .map((s) => ({ ...s, spoken: spokenRef.current.get(s.say) }))
    engine.loop(null)
    engine.setBoard(board[0], board[1])
    engine.setShots(shots)
    const next: Short = { title, board, shots, states: shots.map(() => state) }
    setMine(next)
    setOpen(-1)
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
        if (l.spoken && l.spoken !== l.say)
          spokenRef.current.set(l.say, l.spoken)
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
    const base = loadRuleShots(
      lines,
      mine?.board || sample.board,
      mine?.title || lines[0],
      "pending"
    )
    if (!base) return
    setBusy("building")
    const t0 = Date.now()
    let done = 0
    let bad = 0
    const tick = setInterval(
      () => setMsg(t.building(done, lines.length, secondsSince(t0))),
      300
    )
    try {
      await streamScenes({ lines, lang, memo }, (m) => {
        done++
        const engine = engineRef.current
        if (!engine) return
        if (m.board && (m.board.top || m.board.big))
          engine.setBoard(m.board.top, m.board.big)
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
      setMine(
        (prev) =>
          prev && {
            ...prev,
            states: prev.states.map((s) => (s === "pending" ? "rule" : s)),
          }
      )
      setMsg(errorText(e))
    } finally {
      clearInterval(tick)
      setBusy("")
    }
  }

  // ---------- scene editing ----------
  // Editing the sample makes it yours.
  const base = (): Short =>
    mine || { ...short, shots: short.shots.map((s) => ({ ...s })) }

  // Puts one changed scene into the list and the engine, and plays it. Returns the scene as the engine left it.
  const putShot = (i: number, next: EditShot, state?: SceneState) => {
    const cur = base()
    const shots = cur.shots.slice()
    const states = cur.states.slice()
    shots[i] = next
    if (state) states[i] = state
    setMine({ ...cur, shots, states })
    const engine = engineRef.current
    if (engine) {
      engine.replaceShot(i, next)
      engine.play(i)
    }
    return next
  }

  const replaceAll = (
    shots: EditShot[],
    states: SceneState[],
    from: number
  ) => {
    const cur = base()
    setMine({ ...cur, shots, states })
    setScript(linesOf(shots).join("\n"))
    engineRef.current?.setShots(
      shots,
      Math.max(0, Math.min(from, shots.length - 1))
    )
  }

  const actions: SceneActions = {
    play(i) {
      engineRef.current?.play(i)
    },
    toggle(i) {
      const next = open === i ? -1 : i
      setOpen(next)
      engineRef.current?.loop(next < 0 ? null : next)
      if (next >= 0) engineRef.current?.play(next)
    },
    // typing only changes the list; the engine gets it when the field loses focus
    say(i, value) {
      const cur = base()
      const shots = cur.shots.slice()
      const s = shots[i]
      shots[i] = {
        ...s,
        say: value,
        spoken: s.spokenEdited ? s.spoken : undefined,
      }
      setMine({ ...cur, shots })
    },
    commitText(i) {
      const s = short.shots[i]
      if (!s) return
      setScript(linesOf(short.shots).join("\n"))
      putShot(i, { ...s })
    },
    async remake(i, dir) {
      if (busy) return
      const prev = short.shots[i]
      const engine = engineRef.current
      if (!prev || !engine) return
      const lines = linesOf(short.shots)
      setBusy("remaking")
      setMsg(t.ed.remaking(i + 1))
      try {
        let got: EditShot | null = null
        await streamScenes(
          { lines, lang, memo, only: i, dir: dir.trim() },
          (m) => {
            if (!m.shot) return
            const fb = engine.scriptToShots(lines.join("\n"))[i]
            got = engine.shotFromAi(m.shot, prev.say, fb, prev)
          }
        )
        if (!got) throw new ClientAiError("ai_failed")
        const made: EditShot = withHist(got, prev)
        if (dir.trim())
          Object.assign(made, { read: dir.trim(), dirEdited: true })
        putShot(i, made, "ai")
        setMsg("")
        show(t.ed.toastRemade(i + 1), () => {
          const back = undoShot(made)
          if (back) putShot(i, back)
        })
      } catch (e) {
        setMsg(errorText(e))
      } finally {
        setBusy("")
      }
    },
    field(i, k, value) {
      const s = short.shots[i]
      const f = s && textFields(s.code)[k]
      if (!f || !s.code) return
      const code = writeField(s.code, f, value)
      if (code == null) return
      const next = putShot(i, withHist({ ...s, code, edited: true }, s))
      if (next.err) {
        putShot(i, s)
        show(t.ed.toastBadText)
      }
    },
    cam(i, preset) {
      const s = short.shots[i]
      const engine = engineRef.current
      if (!s || !engine || s.camSpec?.preset === preset) return
      const c = s.camSpec || { preset }
      putShot(
        i,
        withHist(
          {
            ...s,
            camSpec: { preset, target: c.target, at: c.at },
            cam: engine.camFrom(preset, c.target, c.at),
            edited: true,
          },
          s
        )
      )
    },
    undo(i) {
      const s = short.shots[i]
      const back = s && undoShot(s)
      if (!back) return
      putShot(i, back)
      show(t.ed.toastUndone(i + 1))
    },
    remove(i) {
      const cur = base()
      const gone = cur.shots[i]
      const goneState = cur.states[i]
      const shots = cur.shots.filter((_, k) => k !== i)
      const states = cur.states.filter((_, k) => k !== i)
      setOpen(-1)
      engineRef.current?.loop(null)
      replaceAll(shots, states, i)
      show(t.ed.toastDeleted(i + 1), () => {
        const again = shots.slice()
        const againStates = states.slice()
        again.splice(i, 0, gone)
        againStates.splice(i, 0, goneState)
        replaceAll(again, againStates, i)
      })
    },
  }

  // exporting goes straight to the stage, no extra confirm
  const publish = async (r: Recording) => {
    setPub("publishing")
    const engine = engineRef.current
    try {
      await publishShort({
        rec: r,
        idea,
        title: short.title,
        lang,
        board: short.board,
        shots: short.shots,
        durationOf: (x) => (engine ? engine.durationOf(x) : 3),
      })
      setPub("done")
    } catch (e) {
      console.error("publish failed", e)
      setPub("failed")
    }
  }

  return (
    <div className="mx-auto flex min-h-svh max-w-6xl flex-col gap-6 px-4 py-6">
      <header className="flex items-center justify-between gap-4">
        <span className="font-heading text-lg font-semibold">{t.appName}</span>
        <LangSwitch />
      </header>
      <p className="text-balance break-keep text-muted-foreground">{t.tagline}</p>

      <main className="grid items-start gap-8 md:grid-cols-[auto_minmax(0,1fr)]">
        <div className="md:sticky md:top-4">
          <ShortsPlayer
            initial={{ shots: short.shots, board: short.board }}
            badge={mine ? undefined : t.sample}
            onEngine={onEngine}
            onShot={setCurrent}
            onRecorded={(r) => {
              setRec(r)
              publish(r)
            }}
          />
        </div>

        <div className="flex flex-col gap-5">
          {rec && (
            <ExportPanel
              key={rec.at}
              rec={rec}
              state={pub}
              onRetry={() => publish(rec)}
            />
          )}
          <section
            className="flex flex-col gap-5 rounded-2xl border bg-card p-5"
            aria-label={t.ideaLabel}
          >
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
                    if (e.key === "Enter" && !e.nativeEvent.isComposing)
                      onWrite()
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
                    onClick={() => setIdea(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t pt-5">
              <BoardPhotoPicker
                photo={photo}
                onChange={(p) => {
                  setPhoto(p)
                  photoRef.current = p
                  engineRef.current?.setBoardPhoto(p ? p.canvas : null)
                  applyLook(look ? p : null)
                }}
                look={look}
                lookState={lookState}
                onLook={(on) => {
                  setLook(on)
                  applyLook(on ? photo : null)
                }}
              />
            </div>

            <div className="flex flex-col gap-2 border-t pt-5">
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
          </section>

          <SceneList
            shots={short.shots}
            states={short.states}
            current={current}
            open={open}
            busy={!!busy}
            actions={actions}
          />
        </div>
      </main>
      <Toast toast={toast} hide={hide} undoLabel={t.ed.undoBtn} />
    </div>
  )
}
