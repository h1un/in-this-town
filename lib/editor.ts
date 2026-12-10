// Scene editing without the AI: pull the words out of a scene's code (speech bubbles, name tags,
// expressions, signs, billboard) as fields, and write a changed field back into the code.
import type { Shot } from "@/lib/engine/samples"
import type { Lang } from "@/lib/i18n"

export const EXPRS = ["smile", "happy", "sad", "angry", "shock", "love", "tired"] as const
export const CAMS = ["close", "side", "high", "plaza", "kitchen"] as const

export type Field = {
  kind: "say" | "name" | "expr" | "sign" | "board"
  value: string
  start: number
  end: number
  who: string // "mayor" | "hero" | "v0".."v6" | "villagers" | a name tag | ""
  part?: "top" | "big"
}

// Which actor an expression like `api.villagers[2]` or a variable `v` refers to.
function actorLabeler(code: string) {
  const vars: Record<string, string> = {}
  const names: Record<string, string> = {}
  for (const m of code.matchAll(/(\w+)\s*=\s*api\.(mayor|hero|villagers\[(\d)\])/g)) vars[m[1]] = m[3] != null ? "v" + m[3] : m[2]
  const keyOf = (ex: string) => {
    ex = ex.replace(/\s/g, "")
    let m = /^api\.(mayor|hero)$/.exec(ex)
    if (m) return m[1]
    m = /^api\.villagers\[(\d)\]$/.exec(ex)
    if (m) return "v" + m[1]
    return vars[ex] || null
  }
  for (const m of code.matchAll(/([\w.[\]]+)\.name\(\s*(['"])([^'"\\\n]*)\2/g)) {
    const k = keyOf(m[1])
    if (k) names[k] = m[3]
  }
  return (ex: string) => {
    const k = keyOf(ex)
    if (!k) return "villagers"
    return names[k] ? "name:" + names[k] : k
  }
}

export function textFields(code: string | undefined): Field[] {
  if (typeof code !== "string" || !code) return []
  const label = actorLabeler(code)
  const out: Field[] = []
  // each .say/.name/.expr on its own, then walk back along the method chain to find whose it is
  for (const m of code.matchAll(/\.(say|name|expr)\(\s*(['"])([^'"\\\n]*)\2/g)) {
    const end = m.index! + m[0].length - 1
    const head = /(\w+(?:\[\d\])?(?:\.\w+(?:\[\d\])?)*)(?:\.\w+\([^()]*\))*$/.exec(code.slice(0, m.index!))
    out.push({ kind: m[1] as Field["kind"], value: m[3], start: end - m[3].length, end, who: label(head ? head[1] : "") })
  }
  for (const m of code.matchAll(/api\.sign\(\s*(['"])([^'"\\\n]*)\1/g)) {
    const end = m.index! + m[0].length - 1
    out.push({ kind: "sign", value: m[2], start: end - m[2].length, end, who: "" })
  }
  for (const m of code.matchAll(/api\.board\(\s*(['"])([^'"\\\n]*)\1\s*,\s*(['"])([^'"\\\n]*)\3/g)) {
    const s1 = m.index! + m[0].indexOf(m[1]) + 1
    const end2 = m.index! + m[0].length - 1
    out.push(
      { kind: "board", value: m[2], start: s1, end: s1 + m[2].length, who: "", part: "top" },
      { kind: "board", value: m[4], start: end2 - m[4].length, end: end2, who: "", part: "big" }
    )
  }
  return out.sort((a, b) => a.start - b.start)
}

// Returns the new code, or null when the value can't go into the code.
export function writeField(code: string, f: Field, raw: string): string | null {
  const val = String(raw).replace(/['"`\\\n\r]/g, "").trim().slice(0, 30)
  if (f.kind === "expr" && !(EXPRS as readonly string[]).includes(val)) return null
  if (val === f.value) return null
  return code.slice(0, f.start) + val + code.slice(f.end)
}

// ---------- undo: the state before a remake / text / camera change, up to 10 per scene ----------
const SNAP_KEYS = ["code", "camSpec", "cam", "read", "setup", "seed", "act", "fb", "min", "dirEdited", "edited", "err"] as const
export type EditShot = Shot & { hist?: Partial<EditShot>[]; read?: string; dirEdited?: boolean; edited?: boolean; err?: string; spokenEdited?: boolean }

export const snapOf = (s: EditShot): Partial<EditShot> => Object.fromEntries(SNAP_KEYS.map((k) => [k, s[k as keyof EditShot]]))
export const withHist = (next: EditShot, from: EditShot): EditShot => ({ ...next, hist: (from.hist || []).concat([snapOf(from)]).slice(-10) })
export function undo(s: EditShot): EditShot | null {
  const h = s.hist || []
  if (!h.length) return null
  return { ...s, ...h[h.length - 1], hist: h.slice(0, -1) }
}

// ---------- labels ----------
const WORDS: Record<Lang, { mayor: string; hero: string; villager: (n: number) => string; villagers: string; bubble: (w: string) => string; nameTag: string; expr: (w: string) => string; sign: string; boardTop: string; boardBig: string; exprs: Record<string, string>; cams: Record<string, string> }> = {
  en: {
    mayor: "Mayor",
    hero: "Me",
    villager: (n) => `Villager ${n}`,
    villagers: "Villagers",
    bubble: (w) => (w === "Me" ? "My bubble" : `${w}'s bubble`),
    nameTag: "Name tag",
    expr: (w) => (w === "Me" ? "My face" : `${w}'s face`),
    sign: "Sign",
    boardTop: "Billboard top",
    boardBig: "Billboard big text",
    exprs: { smile: "Smile", happy: "Excited", sad: "Sad", angry: "Angry", shock: "Shocked", love: "In love", tired: "Tired" },
    cams: { close: "Close", side: "Side", high: "From above", plaza: "Plaza", kitchen: "Kitchen", sink: "Sink", stove: "Stove", table: "Table", wide: "Road", court: "Court", shops: "Shops", sky: "Sky", hero: "Me", heroClose: "Me, close", heroFace: "My face" },
  },
  ko: {
    mayor: "이장님",
    hero: "나",
    villager: (n) => `주민 ${n}`,
    villagers: "주민들",
    bubble: (w) => `${w} 말풍선`,
    nameTag: "이름표",
    expr: (w) => `${w} 표정`,
    sign: "표지판",
    boardTop: "전광판 윗줄",
    boardBig: "전광판 큰 글자",
    exprs: { smile: "미소", happy: "신남", sad: "슬픔", angry: "화남", shock: "놀람", love: "하트", tired: "지침" },
    cams: { close: "가까이", side: "옆", high: "위에서", plaza: "광장", kitchen: "부엌", sink: "개수대", stove: "화구", table: "식탁", wide: "길", court: "농구장", shops: "가게", sky: "하늘", hero: "나", heroClose: "나 가까이", heroFace: "나 얼굴" },
  },
}

export const editorWords = (lang: Lang) => WORDS[lang]

export function fieldLabel(f: Field, lang: Lang) {
  const w = WORDS[lang]
  const who = f.who.startsWith("name:") ? f.who.slice(5) : f.who === "mayor" ? w.mayor : f.who === "hero" ? w.hero : /^v\d$/.test(f.who) ? w.villager(+f.who.slice(1) + 1) : w.villagers
  if (f.kind === "say") return w.bubble(who)
  if (f.kind === "name") return w.nameTag
  if (f.kind === "expr") return w.expr(who)
  if (f.kind === "sign") return w.sign
  return f.part === "top" ? w.boardTop : w.boardBig
}
