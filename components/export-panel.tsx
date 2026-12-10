"use client"

import { useEffect, useRef } from "react"

import { useLang } from "@/lib/i18n"
import type { Recording } from "@/lib/recorder"
import { Button } from "@/components/ui/button"

// After export: the recorded video and a download button. Nothing is uploaded.
export function ExportPanel({ rec }: { rec: Recording }) {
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
    <section
      className="flex flex-col gap-3 rounded-2xl border bg-card p-5"
      aria-label={t.ex.done}
    >
      <p className="font-semibold">{t.ex.done}</p>
      <div className="flex flex-wrap items-start gap-4">
        <video
          ref={videoRef}
          controls
          playsInline
          className="h-64 rounded-xl bg-black"
          style={{ aspectRatio: "9 / 16" }}
        />
        <Button asChild>
          <a ref={linkRef} download={`in-this-town.${rec.ext}`}>
            {t.ex.download}
          </a>
        </Button>
      </div>
    </section>
  )
}
