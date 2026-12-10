import type { Shot } from "./samples"

export type EngineEvent = "shot" | "fail" | "voice"

export type Engine = {
  setShots(shots: Shot[], from?: number): void
  replaceShot(i: number, shot: Shot): void
  readonly shots: Shot[]
  readonly current: number
  readonly playing: boolean
  play(i?: number): void
  pause(): void
  loop(i: number | null): void
  setBoxed(on: boolean): void
  setSound(on: boolean): void
  setBoard(top?: string, big?: string): void
  durationOf(shot: Shot): number
  setFrameHook(fn: ((canvas: HTMLCanvasElement, state: { text: string; boxed: boolean; popAge: number; cur: number }) => void) | null): void
  prepareVoices(): Promise<unknown>
  totalDuration(): number
  setBoardPhoto(img: HTMLImageElement | HTMLCanvasElement | null): void
  setMayorStyle(style: MayorStyle | null): void
  lock(on: boolean): void
  scriptToShots(text: string): Shot[]
  shotFromAi(r: unknown, say: string, fb: Shot, old?: Shot): Shot
  camFrom(preset: string, target?: string, at?: number[]): Shot["cam"]
  dispose(): void
}

export function createEngine(opts: {
  stage: HTMLElement
  subEl: HTMLElement
  barsEl: HTMLElement
  lang?: "en" | "ko"
  voice?: unknown
  on?: (type: EngineEvent, arg: unknown) => void
}): Engine

export function koSpoken(text: string): string

export type MayorStyle = {
  skin?: string
  hair?: string
  hairStyle?: "short" | "bob" | "curly" | "long" | "bald"
  shirt?: string
  pants?: string
  shoes?: string
  hat?: "crown" | "cap" | "none"
  capColor?: string
  outfit?: "hoodie" | "suit"
}
