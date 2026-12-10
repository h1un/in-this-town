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
