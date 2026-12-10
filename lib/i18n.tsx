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
    ideaLabel: "One-line idea",
    ideaHint: "Write one line. The AI writes the script, one line per scene.",
    ideaPlaceholder: "The mayor is secretly a cat",
    ideaChips: ["The mayor is secretly a cat", "Everyone parties while I work late", "Morning greetings are rap battles"],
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
    needIdea: "Write one line first. e.g. The mayor is secretly a cat",
    needScript: "The script is empty. Write at least one line.",
    sceneState: { rule: "simple staging", pending: "AI is directing…", ai: "AI scene", fail: "simple staging (AI didn't answer)" },
    ed: {
      caption: (n: number) => `Scene ${n} caption`,
      spoken: "Reads",
      spokenAria: (n: number) => `Scene ${n}: text the narrator reads`,
      playFrom: (n: number) => `Play from scene ${n}`,
      edit: (n: number) => `Edit scene ${n}`,
      collapse: (n: number) => `Close scene ${n}`,
      dirLabel: "Direction",
      dirHint: "Write how the scene should look, then remake it. The AI redoes only this scene (about 10s).",
      dirPlaceholder: "e.g. the mayor watches with arms crossed, camera closer",
      remake: "Remake this scene",
      remaking: (n: number) => `Remaking scene ${n}…`,
      fieldsLabel: "Words & faces",
      fieldsHint: "Changes show right away (no AI).",
      camLabel: "Camera",
      undo: (n: number) => (n ? `Undo (${n})` : "Undo"),
      del: "Delete scene",
      codeFailed: "AI code failed → simple staging",
      toastRemade: (n: number) => `Remade scene ${n}`,
      toastUndone: (n: number) => `Undid scene ${n}`,
      toastDeleted: (n: number) => `Deleted scene ${n}`,
      toastBadText: "That text can't go in the scene, so it was put back",
      undoBtn: "Undo",
      loopNote: "The open scene loops on the stage while you edit.",
    },
    ex: {
      export: "Export & publish",
      recording: (s: number, total: number) => `Recording… ${s} / ${total}s`,
      recordNote: "It records in real time from the start, with captions and sound, then goes straight up on the stage.",
      done: "Your video is ready.",
      download: "Download",
      publish: "Publish to the stage",
      confirm: "Only the video becomes public. Scene code stays yours. Publish?",
      yes: "Publish",
      cancel: "Cancel",
      publishing: "Publishing…",
      published: "Published. It's on the stage now.",
      openStage: "Open the stage",
      noRecorder: "This browser can't record video. Try Chrome or Safari.",
      failed: "Couldn't publish. Try again.",
      retry: "Try again",
    },
    st: {
      title: "In This Town · Stage",
      here: (n: number) => `${n} here now`,
      shorts: (n: number) => `${n} ${n === 1 ? "short" : "shorts"}`,
      empty: "No shorts yet. Make the first one!",
      sound: "Tap for sound",
      back: "Make yours",
      open: "See all shorts",
    },
    ph: {
      label: "Mayor's billboard photo (optional)",
      hint: "Puts a photo on the mayor's billboard. It only shows in scenes where the billboard is on screen. Exported videos go public on the stage, so only use a photo of you or one you have permission to share.",
      pick: "Choose a photo",
      change: "Change photo",
      remove: "Remove",
      alt: "Billboard photo",
      publishNote: "The billboard photo will be public too. Only use a photo of you, or one you have permission to share.",
      look: "Make the mayor look like the photo",
      lookHint: "The AI looks at the photo and picks the mayor's hair, skin and clothes. The photo is sent to OpenAI for this.",
      lookWorking: "Looking at the photo…",
      lookDone: "Done. The mayor now looks like the photo.",
      lookFailed: "Couldn't read the photo. Try another one.",
    },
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
    ideaLabel: "한 줄 아이디어",
    ideaHint: "한 줄만 쓰면 AI가 대본을 써 줘. 대본 한 줄이 장면 하나야.",
    ideaPlaceholder: "이장님이 사실 고양이임",
    ideaChips: ["이장님이 사실 고양이임", "다들 파티 가는데 나만 야근", "아침 인사가 랩 배틀임"],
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
    needIdea: "아이디어를 한 줄 적어 줘. 예) 이장님이 사실 고양이임",
    needScript: "대본이 비어 있어. 한 줄 이상 적어 줘.",
    sceneState: { rule: "기본 연출", pending: "AI가 짜는 중…", ai: "AI 연출", fail: "기본 연출 (AI 응답 없음)" },
    ed: {
      caption: (n: number) => `${n}번 장면 자막`,
      spoken: "읽기",
      spokenAria: (n: number) => `${n}번 장면 목소리가 읽는 글`,
      playFrom: (n: number) => `${n}번부터 재생`,
      edit: (n: number) => `${n}번 장면 고치기`,
      collapse: (n: number) => `${n}번 장면 접기`,
      dirLabel: "연출 적기",
      dirHint: "적고 다시 만들면 AI가 이 장면만 새로 짜 (약 10초).",
      dirPlaceholder: "예) 이장님이 팔짱 끼고 감시, 카메라는 더 가까이",
      remake: "이 장면 다시 만들기",
      remaking: (n: number) => `${n}번 장면을 다시 만드는 중…`,
      fieldsLabel: "글자·표정",
      fieldsHint: "고치면 바로 바뀌어 (AI 안 씀).",
      camLabel: "카메라",
      undo: (n: number) => (n ? `되돌리기 (${n})` : "되돌리기"),
      del: "장면 지우기",
      codeFailed: "AI 코드 실패 → 기본 연출",
      toastRemade: (n: number) => `${n}번 장면 다시 만들었어`,
      toastUndone: (n: number) => `${n}번 장면을 되돌렸어`,
      toastDeleted: (n: number) => `${n}번 장면을 지웠어`,
      toastBadText: "그 글자는 장면에 넣을 수 없어서 원래대로 돌렸어",
      undoBtn: "되돌리기",
      loopNote: "펼친 장면은 고치는 동안 반복 재생돼.",
    },
    ex: {
      export: "내보내고 무대에 올리기",
      recording: (s: number, total: number) => `녹화 중… ${s} / ${total}초`,
      recordNote: "처음부터 실시간으로 녹화해. 자막과 소리가 같이 들어가고, 끝나면 바로 무대에 올라가.",
      done: "영상이 준비됐어.",
      download: "내려받기",
      publish: "무대에 올리기",
      confirm: "영상만 공개되고 장면 코드는 너만 볼 수 있어. 올릴까?",
      yes: "올리기",
      cancel: "취소",
      publishing: "올리는 중…",
      published: "올렸어. 지금 무대에 떠 있어.",
      openStage: "무대 보기",
      noRecorder: "이 브라우저는 영상 녹화가 안 돼. 크롬이나 사파리로 해 줘.",
      failed: "올리지 못했어. 다시 해 줘.",
      retry: "다시 올리기",
    },
    st: {
      title: "In This Town · 무대",
      here: (n: number) => `지금 접속 ${n}명`,
      shorts: (n: number) => `쇼츠 ${n}편`,
      empty: "아직 쇼츠가 없어. 첫 번째로 만들어 봐!",
      sound: "눌러서 소리 켜기",
      back: "만들러 가기",
      open: "모아 보기",
    },
    ph: {
      label: "이장님 팻말 사진 (선택)",
      hint: "이장님 팻말에 사진을 넣어. 팻말이 화면에 나오는 장면에서만 보여. 내보낸 영상은 무대에 공개되니까 내 사진이나 허락받은 사진만 써 줘.",
      pick: "사진 고르기",
      change: "사진 바꾸기",
      remove: "빼기",
      alt: "팻말 사진",
      publishNote: "팻말 사진도 같이 공개돼. 내 사진이나 허락받은 사진만 써 줘.",
      look: "이장님도 사진처럼 꾸미기",
      lookHint: "AI가 사진을 보고 이장님 머리·피부·옷을 골라 줘. 이때 사진이 OpenAI로 보내져.",
      lookWorking: "사진 보는 중…",
      lookDone: "됐어. 이장님이 사진처럼 바뀌었어.",
      lookFailed: "사진을 못 읽었어. 다른 사진으로 해 줘.",
    },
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
