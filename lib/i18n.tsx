"use client"

// English first; Korean is a translation. The choice is kept in localStorage.
import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react"

export type Lang = "en" | "ko"
export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "ko", label: "한국어" },
]

const DICT = {
  en: {
    appName: "In This Town",
    tagline: "Type one line. Get a blocky vertical short. Fix it scene by scene.",
    sample: "Sample short",
    playAll: "Play from start",
    pause: "Pause",
    resume: "Resume",
    captionsWord: "Captions: word by word",
    captionsLine: "Captions: full line",
    stageHint: "Rendered live in your browser. The AI writes each scene as code; the engine plays it.",
    stageLabel: "Preview",
    loadFail: "Couldn't start the 3D preview. Please refresh.",
    language: "Language",
    signIn: "Sign in",
    scene: (n: number) => `Scene ${n}`,
    soundOn: "Sound on",
    soundOff: "Sound off",
    ideaLabel: "Your town's rule",
    ideaHint: "Write one line. The AI writes the script: rule → it gets worse → except me → punchline.",
    ideaPlaceholder: "In this town, the mayor is a cat",
    ideaChips: ["the mayor is a cat", "everyone parties but I work late", "morning greetings are rap"],
    ideaPrefix: "In this town, ",
    writeScript: "Write script",
    scriptLabel: "Script",
    scriptHint: "One line = one scene. Edit lines here, then make the scenes. The preview already plays with simple staging.",
    memoLabel: "Notes for every scene (optional)",
    memoPlaceholder: "e.g. close-up cameras, the mayor always wears a crown, everyone faints at the end",
    makeScenes: "Make scenes",
    writing: (s: number) => `Writing the script… ${s}s`,
    wrote: (n: number, s: number) => `Wrote ${n} lines (${s}s). Edit them, then make the scenes.`,
    building: (d: number, n: number, s: number) => `The AI is directing scenes… ${d}/${n} · ${s}s`,
    built: (n: number, s: number, bad: number) => `Directed ${n} scenes (${s}s).` + (bad ? ` ${bad} fell back to simple staging.` : ""),
    needIdea: "Write one line first. e.g. In this town, the mayor is a cat",
    needScript: "The script is empty. Write at least one line.",
    sceneState: { rule: "simple staging", pending: "AI is directing…", ai: "AI scene", fail: "simple staging (AI didn't answer)" },
    errors: {
      signed_out: "Couldn't sign you in. Refresh and try again.",
      daily_limit: "You've used today's AI limit. Editing and playback still work.",
      budget: "The event's AI budget is used up. Editing and playback still work.",
      busy: "Too many requests right now. Wait a moment and try again.",
      ai_failed: "The AI didn't answer. Try once more.",
      offline: "You're offline. Check your connection.",
      empty: "Nothing to send.",
    },
  },
  ko: {
    appName: "In This Town",
    tagline: "한 줄만 쓰면 블록 세로 쇼츠가 나와. 장면 하나씩 고치면 돼.",
    sample: "샘플 쇼츠",
    playAll: "처음부터 재생",
    pause: "일시정지",
    resume: "이어서 재생",
    captionsWord: "자막: 한 단어씩",
    captionsLine: "자막: 문장",
    stageHint: "브라우저가 실시간으로 그리는 화면이야. AI가 장면을 코드로 짜고 엔진이 재생해.",
    stageLabel: "미리보기",
    loadFail: "3D 미리보기를 시작하지 못했어. 새로고침해 줘.",
    language: "언어",
    signIn: "로그인",
    scene: (n: number) => `${n}번 장면`,
    soundOn: "소리 켜기",
    soundOff: "소리 끄기",
    ideaLabel: "마을 규칙",
    ideaHint: "한 줄만 쓰면 AI가 대본을 써 줘. 규칙 → 점점 심해짐 → 나만 빼고 → 마무리 순서야.",
    ideaPlaceholder: "이 마을에서는 이장님이 고양이임",
    ideaChips: ["이장님이 고양이임", "다들 파티 가는데 나만 야근", "아침 인사가 랩임"],
    ideaPrefix: "이 마을에서는 ",
    writeScript: "대본 쓰기",
    scriptLabel: "대본",
    scriptHint: "한 줄이 장면 하나야. 여기서 고친 다음 장면을 만들어. 미리보기는 기본 연출로 벌써 재생돼.",
    memoLabel: "전체 연출 메모 (선택)",
    memoPlaceholder: "예) 카메라는 얼굴 가까이, 이장님은 항상 왕관, 마지막 장면은 다 같이 쓰러짐",
    makeScenes: "장면 만들기",
    writing: (s: number) => `대본 쓰는 중… ${s}초`,
    wrote: (n: number, s: number) => `대본 ${n}줄을 썼어 (${s}초). 고칠 줄을 고치고 장면을 만들어.`,
    building: (d: number, n: number, s: number) => `AI가 장면을 짜는 중… ${d}/${n} · ${s}초`,
    built: (n: number, s: number, bad: number) => `장면 ${n}개를 연출했어 (${s}초).` + (bad ? ` ${bad}개는 기본 연출로 뒀어.` : ""),
    needIdea: "설정을 한 줄 적어 줘. 예) 이 마을에서는 이장님이 고양이임",
    needScript: "대본이 비어 있어. 한 줄 이상 적어 줘.",
    sceneState: { rule: "기본 연출", pending: "AI가 짜는 중…", ai: "AI 연출", fail: "기본 연출 (AI 응답 없음)" },
    errors: {
      signed_out: "로그인을 못 했어. 새로고침하고 다시 해 줘.",
      daily_limit: "오늘 AI 한도를 다 썼어. 고치기와 재생은 계속 돼.",
      budget: "행사 AI 예산을 다 썼어. 고치기와 재생은 계속 돼.",
      busy: "요청이 많아. 잠깐 쉬었다가 다시 눌러 줘.",
      ai_failed: "AI가 답을 안 줬어. 한 번 더 눌러 줘.",
      offline: "인터넷 연결이 끊겼어. 연결을 확인해 줘.",
      empty: "보낼 내용이 없어.",
    },
  },
} satisfies Record<Lang, Record<string, unknown>>

export type Dict = (typeof DICT)["en"]

const LangContext = createContext<{ lang: Lang; t: Dict; setLang: (l: Lang) => void }>({
  lang: "en",
  t: DICT.en,
  setLang: () => {},
})

const KEY = "itt-lang"
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  window.addEventListener("storage", fn)
  return () => {
    listeners.delete(fn)
    window.removeEventListener("storage", fn)
  }
}
const readLang = (): Lang => (localStorage.getItem(KEY) === "ko" ? "ko" : "en")

export function LangProvider({ children }: { children: React.ReactNode }) {
  const lang = useSyncExternalStore(subscribe, readLang, (): Lang => "en")

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((l: Lang) => {
    localStorage.setItem(KEY, l)
    listeners.forEach((fn) => fn())
  }, [])

  return <LangContext.Provider value={{ lang, t: DICT[lang], setLang }}>{children}</LangContext.Provider>
}

export const useLang = () => useContext(LangContext)
