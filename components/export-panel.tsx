"use client"

import Link from "next/link"
import { useEffect, useRef } from "react"

import { useLang } from "@/lib/i18n"
import type { Recording } from "@/lib/recorder"
import { Button } from "@/components/ui/button"

export type PublishState = "publishing" | "done" | "failed"

type Props = {
  rec: Recording
  state: PublishState
  onRetry: () => void
}

// After export: the video goes straight to the stage. This shows the result, a download, and a retry if the upload failed.
export function ExportPanel({ rec, state, onRetry }: Props) {
  const { t } = useLang()
  const videoRef = useRef<HTMLVideoElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  // object URL lives exactly as long as this recording is shown
  useEffect(() => {
    const url = URL.createObjectURL(rec.blob)
    if (videoRef.current) videoRef.current.src = url
    if (linkRef.current) linkRef.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [rec])

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5" aria-label={t.ex.done}>
      <p className="font-semibold">{t.ex.done}</p>
      <div className="flex flex-wrap items-start gap-4">
        <video ref={videoRef} controls playsInline className="h-64 rounded-xl bg-black" style={{ aspectRatio: "9 / 16" }} />
        <div className="flex max-w-xs flex-col gap-2 text-sm" role="status">
          {state === "publishing" && <p className="text-muted-foreground">{t.ex.publishing}</p>}
          {state === "done" && (
            <p>
              {t.ex.published}{" "}
              <Link href="/stage" className="font-semibold underline underline-offset-4">
                {t.ex.openStage}
              </Link>
            </p>
          )}
          {state === "failed" && (
            <div className="flex flex-col gap-2 text-destructive">
              {t.ex.failed}
              <Button variant="outline" onClick={onRetry}>
                {t.ex.retry}
              </Button>
            </div>
          )}
          <Button variant="outline" asChild>
            <a ref={linkRef} download={`in-this-town.${rec.ext}`}>
              {t.ex.download}
            </a>
          </Button>
        </div>
      </div>
    </section>
  )
}
