"use client"

// Publishing: save the short (video row + one row per scene) and upload the recording.
// Only the video is public; scene code stays readable by the owner only (RLS).
import { ensureSession } from "@/lib/ai-client"
import type { EditShot } from "@/lib/editor"
import type { Lang } from "@/lib/i18n"
import type { Recording } from "@/lib/recorder"
import { createClient } from "@/lib/supabase/client"

export type PublishInput = {
  rec: Recording
  idea: string
  title: string
  lang: Lang
  board: [string, string]
  shots: EditShot[]
  durationOf: (s: EditShot) => number
}

export async function publishShort(p: PublishInput) {
  await ensureSession()
  const supabase = createClient()
  const { data: userData } = await supabase.auth.getUser()
  const uid = userData.user?.id
  if (!uid) throw new Error("signed_out")

  const { data: video, error: e1 } = await supabase
    .from("videos")
    .insert({ idea: p.idea.slice(0, 200), title: p.title.slice(0, 80), lang: p.lang, board: { top: p.board[0], big: p.board[1] }, status: "draft" })
    .select("id")
    .single()
  if (e1 || !video) throw e1 || new Error("save_failed")

  // if any step fails, drop the half-made draft so it doesn't pile up
  try {
    const path = `${uid}/${video.id}.${p.rec.ext}`
    const { error: e2 } = await supabase.storage.from("renders").upload(path, p.rec.blob, { contentType: p.rec.mime })
    if (e2) throw e2

    const rows = p.shots.map((s, idx) => ({
      video_id: video.id,
      idx,
      say: s.say,
      spoken: s.spoken || null,
      read: s.read || null,
      cam_spec: s.camSpec || null,
      code: s.code || null,
      seed: s.seed ?? null,
      hist: [],
      duration_ms: Math.round(p.durationOf(s) * 1000),
      edited: !!s.edited,
    }))
    const { error: e3 } = await supabase.from("shots").insert(rows)
    if (e3) throw e3

    const { error: e4 } = await supabase.from("videos").update({ status: "published", render_path: path }).eq("id", video.id)
    if (e4) throw e4
  } catch (e) {
    await supabase.from("videos").delete().eq("id", video.id)
    throw e
  }
  const path = `${uid}/${video.id}.${p.rec.ext}`

  return { id: video.id as string, url: supabase.storage.from("renders").getPublicUrl(path).data.publicUrl }
}

export const renderUrl = (path: string) => createClient().storage.from("renders").getPublicUrl(path).data.publicUrl
