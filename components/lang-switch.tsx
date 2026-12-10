"use client"

import { LANGS, useLang } from "@/lib/i18n"

export function LangSwitch() {
  const { lang, t, setLang } = useLang()
  return (
    <div role="group" aria-label={t.language} className="flex rounded-full border p-0.5 text-sm">
      {LANGS.map((l) => (
        <button
          key={l.id}
          type="button"
          onClick={() => setLang(l.id)}
          aria-pressed={lang === l.id}
          className="min-h-9 rounded-full px-3 aria-pressed:bg-foreground aria-pressed:text-background"
        >
          {l.label}
        </button>
      ))}
    </div>
  )
}
