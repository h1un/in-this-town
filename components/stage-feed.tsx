"use client"

import Link from "next/link"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { useLang } from "@/lib/i18n"
import { renderUrl } from "@/lib/publish"
import { createClient } from "@/lib/supabase/client"
import { LangSwitch } from "@/components/lang-switch"

const noop = () => () => {}

type Video = { id: string; title: string; render_path: string | null; published_at: string | null }

// Big screen for the room: newest short plays large, the rest line up as cards.
// New posts arrive live (Realtime), and Presence counts who has the stage open.
export function StageFeed() {
  const { t } = useLang()
  const [videos, setVideos] = useState<Video[]>([])
  const [playing, setPlaying] = useState<string | null>(null)
  const [here, setHere] = useState(1)
  const [muted, setMuted] = useState(true)
  const bigRef = useRef<HTMLVideoElement>(null)
  const host = useSyncExternalStore(noop, () => window.location.host, () => "")

  useEffect(() => {
    const supabase = createClient()
    let alive = true
    supabase
      .from("videos")
      .select("id, title, render_path, published_at")
      .eq("status", "published")
      .order("published_at", { ascending: false })
      .limit(30)
      .then(({ data }) => {
        if (!alive || !data) return
        setVideos(data)
        setPlaying((p) => p || data[0]?.id || null)
      })

    const channel = supabase
      .channel("stage", { config: { presence: { key: crypto.randomUUID() } } })
      .on("postgres_changes", { event: "*", schema: "public", table: "videos", filter: "status=eq.published" }, (payload) => {
        const v = payload.new as Video & { status?: string }
        if (!v?.id || !v.render_path) return
        setVideos((list) => [v, ...list.filter((x) => x.id !== v.id)].slice(0, 30))
        setPlaying(v.id) // a new short takes the big screen
      })
      .on("presence", { event: "sync" }, () => setHere(Math.max(1, Object.keys(channel.presenceState()).length)))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") channel.track({ at: Date.now() })
      })

    return () => {
      alive = false
      supabase.removeChannel(channel)
    }
  }, [])

  const current = videos.find((v) => v.id === playing) || videos[0]

  // after the big one ends, play the next older one
  const next = () => {
    if (!current) return
    const i = videos.findIndex((v) => v.id === current.id)
    const n = videos[(i + 1) % videos.length]
    setPlaying(n?.id || null)
  }

  return (
    <div className="dark flex min-h-svh flex-col gap-6 bg-neutral-950 px-6 py-5 text-white">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t.st.title}</h1>
        <div className="flex items-center gap-4 text-lg">
          <span>{t.st.here(here)}</span>
          <span className="opacity-60">·</span>
          <span>{t.st.shorts(videos.length)}</span>
          <LangSwitch />
        </div>
      </header>

      <main className="grid flex-1 items-start gap-8 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col items-center gap-3">
          {current && current.render_path && (
            <video
              ref={bigRef}
              key={current.id}
              src={renderUrl(current.render_path)}
              autoPlay
              muted={muted}
              playsInline
              onEnded={next}
              className="h-[78vh] rounded-3xl bg-black shadow-2xl"
              style={{ aspectRatio: "9 / 16" }}
            />
          )}
          {!current && (
            <div className="grid h-[78vh] place-items-center rounded-3xl border border-white/20 p-8 text-center text-xl" style={{ aspectRatio: "9 / 16" }}>
              {t.st.empty}
            </div>
          )}
          {current && muted && (
            <button type="button" className="min-h-10 rounded-full bg-white/15 px-4" onClick={() => setMuted(false)}>
              {t.st.sound}
            </button>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-5 rounded-2xl bg-white p-4 text-neutral-900">
            <div className="flex flex-col gap-2">
              <span className="text-2xl font-bold">{t.st.join}</span>
              <Link href="/" className="text-lg underline underline-offset-4">
                {host}
              </Link>
            </div>
          </div>
          <ol className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-3">
            {videos.map((v) => (
              <li key={v.id}>
                <button
                  type="button"
                  onClick={() => setPlaying(v.id)}
                  aria-pressed={v.id === current?.id}
                  className="flex w-full flex-col gap-1 rounded-xl p-1 text-left aria-pressed:bg-white/15"
                >
                  {v.render_path && (
                    <video src={renderUrl(v.render_path) + "#t=0.5"} muted preload="metadata" className="w-full rounded-lg bg-black" style={{ aspectRatio: "9 / 16" }} />
                  )}
                  <span className="line-clamp-2 text-sm">{v.title}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </main>
    </div>
  )
}
