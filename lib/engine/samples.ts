// Sample short shown on the home page before anyone makes their own.
// Scenes are AI-written scene code (generated once, then fixed here with set seeds); words differ per language.
import type { Lang } from "@/lib/i18n"

import SHOTS from "./sample-shots.json"

export type Shot = {
  say: string
  setup?: "road" | "plaza"
  min?: number
  cam: { from: number[]; to: number[]; look: number[] }
  camSpec?: { preset: string; target?: string; at?: number[] } | null
  act?: { who: string; do: string }[]
  fx?: string[]
  code?: string
  fb?: { act: { who: string; do: string }[]; fx?: string[] }
  seed?: number
  spoken?: string
  read?: string // the AI's note on what the scene shows
}

const BOARD: Record<Lang, [string, string]> = {
  en: ["Our mayor", "Chenle"],
  ko: ["우리 이장님", "천러"],
}

export function sampleShort(lang: Lang): { title: string; board: [string, string]; shots: Shot[] } {
  const shots = (SHOTS[lang] as Shot[]).map((s) => ({ ...s }))
  return { title: shots[0].say, board: BOARD[lang], shots }
}
