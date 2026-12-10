// Sample short shown on the home page before anyone makes their own.
// Same staging in every language; only the words change.
import type { Lang } from "@/lib/i18n"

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
}

const LINES: Record<Lang, { lines: string[]; sign: string; cheer: string; board: [string, string] }> = {
  en: {
    lines: [
      "In this town, the mayor is Supabase",
      "So everyone says hello with 'select star'",
      "Skip the hello and a mole drags you underground",
      "On launch day, everyone throws a balloon party",
      "Except me",
      "huss… huss… huss…",
      "I have a deploy tomorrow",
    ],
    sign: "LAUNCH PARTY",
    cheer: "Everyone!",
    board: ["Our mayor", "Supabase"],
  },
  ko: {
    lines: [
      "이 마을에서는 이장님이 Supabase임",
      "그래서 주민들 인사는 '셀렉트 별' 임",
      "인사 빼먹으면 두더지가 땅속으로 끌고 감",
      "출시일엔 다 같이 풍선 파티를 함",
      "근데 나만 빼고",
      "줴줴이야",
      "나는 내일 배포가 있으니까",
    ],
    sign: "출시 파티",
    cheer: "다 같이!",
    board: ["이장님", "Supabase"],
  },
}

const PARTY_ACTS = [
  { who: "villagers", do: "shirt" },
  { who: "villagers", do: "jump" },
  { who: "mayor", do: "jump" },
]

export function sampleShort(lang: Lang): { title: string; board: [string, string]; shots: Shot[] } {
  const t = LINES[lang]
  const [l0, l1, l2, l3, l4, l5, l6] = t.lines
  const shots: Shot[] = [
    { say: l0, setup: "road", min: 4.6, cam: { from: [0, 3.4, 16], to: [0, 3.8, -4], look: [0, 3, -32] }, act: [{ who: "villagers", do: "walkPlaza" }] },
    { say: l1, setup: "plaza", min: 3.4, cam: { from: [9, 4.5, -15], to: [6.5, 3.4, -19], look: [0, 2.2, -28] }, act: [{ who: "villagers", do: "bow" }] },
    { say: l2, setup: "plaza", min: 3.6, cam: { from: [-6.5, 2.6, -17], to: [-5.4, 2.2, -19], look: [-3, 1.2, -23] }, act: [{ who: "v2", do: "sink" }], fx: ["shake"] },
    {
      // AI-style scene code: the engine runs it with a fixed seed
      say: l3,
      setup: "plaza",
      min: 3.8,
      cam: { from: [0, 11, -10], to: [0, 9, -14], look: [0, 1.5, -27] },
      camSpec: { preset: "high" },
      act: [],
      seed: 20261210,
      code: `api.prop('balloon', -4, -25, 1).float(); api.prop('balloon', 4, -25, 1).float(); api.prop('cake', 0, -26, 1.2); api.sign('${t.sign}', 0, -33, '#ff4f8b', '#ffffff').face(0, -10); api.villagers.forEach(v => v.cheer()); api.mayor.say('${t.cheer}'); api.fx('confetti');`,
      fb: { act: PARTY_ACTS, fx: ["confetti"] },
    },
    { say: l4, setup: "plaza", min: 2.2, cam: { from: [8.6, 2.4, -4.5], to: [8.9, 2.3, -5.5], look: [11, 1.6, -12] }, act: [{ who: "hero", do: "dribble" }] },
    { say: l5, setup: "plaza", min: 3.2, cam: { from: [9.1, 2.7, -6.4], to: [9.6, 2.6, -7.6], look: [11, 2.1, -12] }, act: [{ who: "hero", do: "dribble" }] },
    {
      // the hero works on a laptop while everyone else parties
      say: l6,
      setup: "plaza",
      min: 3,
      cam: { from: [10.4, 3.4, -7.4], to: [10.6, 3.1, -8.4], look: [11, 1.8, -12] },
      act: [],
      seed: 20261211,
      code: `api.prop('table', 11, -10.9, 0.62); api.prop('laptop', 11, -10.9, 0.75, 1.1); api.hero.type(); api.hero.expr('tired');`,
      fb: { act: [{ who: "hero", do: "stare" }] },
    },
  ]
  return { title: l0, board: t.board, shots }
}
