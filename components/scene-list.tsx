"use client"

import { useState } from "react"

import { CAMS, EXPRS, editorWords, fieldLabel, textFields, type EditShot } from "@/lib/editor"
import { useLang } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

export type SceneState = "rule" | "pending" | "ai" | "fail"

export type SceneActions = {
  play(i: number): void
  toggle(i: number): void
  say(i: number, value: string): void
  spoken(i: number, value: string): void
  commitText(i: number): void
  remake(i: number, dir: string): void
  field(i: number, k: number, value: string): void
  cam(i: number, preset: string): void
  undo(i: number): void
  remove(i: number): void
}

type Props = {
  shots: EditShot[]
  states: SceneState[]
  current: number
  open: number
  busy: boolean
  actions: SceneActions
}

const needsSpoken = (s: EditShot) => !!s.spokenEdited || /[0-9%]/.test(s.say) || (!!s.spoken && s.spoken.trim() !== s.say.trim())

export function SceneList({ shots, states, current, open, busy, actions }: Props) {
  const { t } = useLang()
  return (
    <div className="flex flex-col gap-2">
      <ol className="flex flex-col gap-2">
        {shots.map((s, i) => (
          <SceneRow key={i} i={i} s={s} state={states[i]} on={i === current} isOpen={i === open} busy={busy} actions={actions} />
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">{t.ed.loopNote}</p>
    </div>
  )
}

function SceneRow({ i, s, state, on, isOpen, busy, actions }: { i: number; s: EditShot; state: SceneState; on: boolean; isOpen: boolean; busy: boolean; actions: SceneActions }) {
  const { t } = useLang()
  const status = s.err ? t.ed.codeFailed : t.sceneState[state]
  return (
    <li className={cn("rounded-xl border p-2 transition-colors", on && "border-primary bg-primary/5")}>
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2">
        <span className={cn("grid size-8 place-items-center rounded-lg bg-muted text-sm font-bold", on && "bg-primary text-primary-foreground")}>{i + 1}</span>
        <div className="min-w-0">
          <input
            value={s.say}
            aria-label={t.ed.caption(i + 1)}
            className="h-10 w-full rounded-lg border border-transparent bg-transparent px-2 hover:border-border focus-visible:border-ring focus-visible:outline-none"
            onChange={(e) => actions.say(i, e.target.value)}
            onBlur={() => actions.commitText(i)}
          />
          {needsSpoken(s) && (
            <label className="flex items-center gap-2 px-2 text-xs text-muted-foreground">
              {t.ed.spoken}
              <input
                value={s.spoken ?? ""}
                aria-label={t.ed.spokenAria(i + 1)}
                className="h-7 flex-1 rounded-md border border-dashed bg-transparent px-2 text-sm"
                onChange={(e) => actions.spoken(i, e.target.value)}
                onBlur={() => actions.commitText(i)}
              />
            </label>
          )}
          <span className="block px-2 text-xs text-muted-foreground">{status}</span>
        </div>
        <span className="flex gap-1">
          <Button variant="outline" size="icon" className="size-10" aria-label={t.ed.playFrom(i + 1)} onClick={() => actions.play(i)}>
            ▶
          </Button>
          <Button
            variant={isOpen ? "secondary" : "outline"}
            size="icon"
            className="size-10"
            aria-expanded={isOpen}
            aria-label={isOpen ? t.ed.collapse(i + 1) : t.ed.edit(i + 1)}
            onClick={() => actions.toggle(i)}
          >
            {isOpen ? "▴" : "✎"}
          </Button>
        </span>
      </div>
      {isOpen && <SceneMore i={i} s={s} busy={busy} actions={actions} />}
    </li>
  )
}

function SceneMore({ i, s, busy, actions }: { i: number; s: EditShot; busy: boolean; actions: SceneActions }) {
  const { lang, t } = useLang()
  const w = editorWords(lang)
  const [dir, setDir] = useState(s.dirEdited ? s.read || "" : "")
  const fields = textFields(s.code)
  const preset = s.camSpec?.preset
  const cams: string[] = preset && !(CAMS as readonly string[]).includes(preset) ? [preset, ...CAMS] : [...CAMS]
  const histN = (s.hist || []).length

  return (
    <div className="mt-2 flex flex-col gap-3 border-t border-dashed px-1 pt-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`dir-${i}`} className="text-xs font-bold text-muted-foreground">
          {t.ed.dirLabel} <span className="font-normal">· {t.ed.dirHint}</span>
        </label>
        <textarea
          id={`dir-${i}`}
          value={dir}
          rows={2}
          maxLength={200}
          placeholder={s.read || t.ed.dirPlaceholder}
          className="rounded-lg border bg-background px-3 py-2 text-sm"
          onChange={(e) => setDir(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) actions.remake(i, dir)
          }}
        />
        <div>
          <Button onClick={() => actions.remake(i, dir)} disabled={busy}>
            {t.ed.remake}
          </Button>
        </div>
      </div>

      {fields.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-bold text-muted-foreground">
            {t.ed.fieldsLabel} <span className="font-normal">· {t.ed.fieldsHint}</span>
          </span>
          <div className="grid gap-2 sm:grid-cols-2">
            {fields.map((f, k) => (
              <label key={`${k}-${f.start}`} className="flex flex-col gap-1 text-xs text-muted-foreground">
                {fieldLabel(f, lang)}
                {f.kind === "expr" && (
                  <select
                    value={f.value}
                    className="h-9 rounded-lg border bg-background px-2 text-sm text-foreground"
                    onChange={(e) => actions.field(i, k, e.target.value)}
                  >
                    {EXPRS.map((x) => (
                      <option key={x} value={x}>
                        {w.exprs[x]}
                      </option>
                    ))}
                  </select>
                )}
                {f.kind !== "expr" && <FieldInput value={f.value} onCommit={(v) => actions.field(i, k, v)} />}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-bold text-muted-foreground">{t.ed.camLabel}</span>
        <div className="flex flex-wrap gap-1.5">
          {cams.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={p === preset}
              className="min-h-9 rounded-full border px-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:font-semibold"
              onClick={() => actions.cam(i, p)}
            >
              {w.cams[p] || p}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={!histN} onClick={() => actions.undo(i)}>
          {t.ed.undo(histN)}
        </Button>
        <span className="flex-1" />
        <Button variant="outline" onClick={() => actions.remove(i)}>
          {t.ed.del}
        </Button>
      </div>
    </div>
  )
}

// Text field that applies on Enter or when it loses focus, so each keystroke doesn't restart the scene.
function FieldInput({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [base, setBase] = useState(value)
  if (base !== value) {
    setBase(value)
    setDraft(value)
  }
  return (
    <input
      value={draft}
      maxLength={30}
      spellCheck={false}
      className="h-9 rounded-lg border bg-background px-2 text-sm text-foreground"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => onCommit(draft)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur()
      }}
    />
  )
}
