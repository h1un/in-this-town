"use client"

import Link from "next/link"
import { useMemo } from "react"

import { sampleShort } from "@/lib/engine/samples"
import { useLang } from "@/lib/i18n"
import { LangSwitch } from "@/components/lang-switch"
import { ShortsPlayer } from "@/components/shorts-player"

export function Home() {
  const { lang, t } = useLang()
  const sample = useMemo(() => sampleShort(lang), [lang])

  return (
    <div className="mx-auto flex min-h-svh max-w-5xl flex-col gap-8 px-4 py-6">
      <header className="flex items-center justify-between gap-4">
        <span className="font-heading text-lg font-semibold">{t.appName}</span>
        <div className="flex items-center gap-3">
          <LangSwitch />
          <Link href="/auth/login" className="text-sm underline-offset-4 hover:underline">
            {t.signIn}
          </Link>
        </div>
      </header>
      <main className="flex flex-col items-center gap-6">
        <p className="max-w-md text-center text-balance text-muted-foreground">{t.tagline}</p>
        <ShortsPlayer shots={sample.shots} board={sample.board} badge={t.sample} />
      </main>
    </div>
  )
}
