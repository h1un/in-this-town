"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"

import { useLang } from "@/lib/i18n"
import type { Recording } from "@/lib/recorder"
import { Button } from "@/components/ui/button"

type Props = {
  rec: Recording
  onPublish: () => Promise<void>
  note?: string
}

// After export: preview, download, and publish (one confirm, since it goes public).
export function ExportPanel({ rec, onPublish, note }: Props) {
  const { t } = useLang()
  const [step, setStep] = useState<"idle" | "confirm" | "publishing" | "done" | "failed">("idle")
  const videoRef = useRef<HTMLVideoElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  // object URL lives exactly as long as this recording is shown
  useEffect(() => {
    const url = URL.createObjectURL(rec.blob)
    if (videoRef.current) videoRef.current.src = url
    if (linkRef.current) linkRef.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [rec])

  const publish = async () => {
    setStep("publishing")
    try {
      await onPublish()
      setStep("done")
    } catch (e) {
      console.error("publish failed", e)
      setStep("failed")
    }
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5" aria-label={t.ex.done}>
      <p className="font-semibold">{t.ex.done}</p>
      <div className="flex flex-wrap items-start gap-4">
        <video ref={videoRef} controls playsInline className="h-64 rounded-xl bg-black" style={{ aspectRatio: "9 / 16" }} />
        <div className="flex flex-col gap-2">
          <Button variant="outline" asChild>
            <a ref={linkRef} download={`in-this-town.${rec.ext}`}>
              {t.ex.download}
            </a>
          </Button>
          {step === "idle" && <Button onClick={() => setStep("confirm")}>{t.ex.publish}</Button>}
          {step === "confirm" && (
            <div className="flex max-w-xs flex-col gap-2 rounded-xl border p-3 text-sm">
              {t.ex.confirm}
              {note && <span className="font-medium">{note}</span>}
              <div className="flex gap-2">
                <Button onClick={publish}>{t.ex.yes}</Button>
                <Button variant="outline" onClick={() => setStep("idle")}>
                  {t.ex.cancel}
                </Button>
              </div>
            </div>
          )}
          {step === "publishing" && <p className="text-sm text-muted-foreground">{t.ex.publishing}</p>}
          {step === "done" && (
            <p className="text-sm">
              {t.ex.published}{" "}
              <Link href="/stage" className="font-semibold underline underline-offset-4">
                {t.ex.openStage}
              </Link>
            </p>
          )}
          {step === "failed" && (
            <div className="flex flex-col gap-2 text-sm text-destructive">
              {t.ex.failed}
              <Button variant="outline" onClick={publish}>
                {t.ex.publish}
              </Button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
