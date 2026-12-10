"use client"

import { useRef } from "react"

import { useLang } from "@/lib/i18n"
import { Button } from "@/components/ui/button"

export type BoardPhoto = { url: string; canvas: HTMLCanvasElement }
export type LookState = "off" | "working" | "done" | "failed"

// small JPEG for the AI to look at
export const photoData = (p: BoardPhoto) => {
  const k = Math.min(1, 384 / Math.max(p.canvas.width, p.canvas.height))
  const c = document.createElement("canvas")
  c.width = Math.round(p.canvas.width * k)
  c.height = Math.round(p.canvas.height * k)
  c.getContext("2d")!.drawImage(p.canvas, 0, 0, c.width, c.height)
  return c.toDataURL("image/jpeg", 0.8)
}

// Reads the picked image in the browser and shrinks it; nothing is uploaded until the video is published.
async function toPhoto(file: File): Promise<BoardPhoto> {
  const url = URL.createObjectURL(file)
  const img = new Image()
  img.src = url
  await img.decode()
  const k = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement("canvas")
  canvas.width = Math.round(img.naturalWidth * k)
  canvas.height = Math.round(img.naturalHeight * k)
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return { url, canvas }
}

export function BoardPhotoPicker({
  photo,
  onChange,
  look,
  lookState,
  onLook,
}: {
  photo: BoardPhoto | null
  onChange: (p: BoardPhoto | null) => void
  look: boolean
  lookState: LookState
  onLook: (on: boolean) => void
}) {
  const { t } = useLang()
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div className="flex flex-col gap-2">
      <span className="font-semibold">{t.ph.label}</span>
      <p className="text-sm text-muted-foreground">{t.ph.hint}</p>
      <div className="flex flex-wrap items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
        {photo && <img src={photo.url} alt={t.ph.alt} className="size-14 rounded-lg border object-cover" />}
        <Button variant="outline" onClick={() => inputRef.current?.click()}>
          {photo ? t.ph.change : t.ph.pick}
        </Button>
        {photo && (
          <Button
            variant="ghost"
            onClick={() => {
              URL.revokeObjectURL(photo.url)
              onChange(null)
            }}
          >
            {t.ph.remove}
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-label={t.ph.pick}
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ""
            if (!file) return
            try {
              if (photo) URL.revokeObjectURL(photo.url)
              onChange(await toPhoto(file))
            } catch {
              /* not an image the browser can read */
            }
          }}
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4" checked={look} onChange={(e) => onLook(e.target.checked)} />
        <span>
          <span className="font-medium">{t.ph.look}</span>
          <span className="block text-muted-foreground">
            {lookState === "working" ? t.ph.lookWorking : lookState === "done" ? t.ph.lookDone : lookState === "failed" ? t.ph.lookFailed : t.ph.lookHint}
          </span>
        </span>
      </label>
    </div>
  )
}
