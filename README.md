# In This Town

**Type one line. Get a blocky vertical short. Fix it scene by scene.**

Live: https://in-this-town-supabase.vercel.app · Stage: https://in-this-town-supabase.vercel.app/stage

![In This Town: the sample short playing next to the idea and script editor](docs/images/screenshot.png)

In This Town makes 9:16 shorts about a tiny blocky town. You type one idea, and the AI writes a short script, then writes **code** for every scene. A three.js engine runs that code in your browser, with deadpan narration and word-by-word captions. When something looks off, you fix just that scene, export the video, and publish it to a shared stage that updates live.

Built in 90 minutes for Supabase Builder Day (Seoul, 2026-12-10).

[한국어 설명은 아래에 있어요.](#한국어)

## How it works

```
one-line idea ─▶ script AI ─▶ script (1 line = 1 scene) ─▶ you edit
                                       │
                                       ▼
             scene AI (all lines in parallel) ─▶ scene code { code, seed }
                                       │
                                       ▼
       three.js engine runs it in a sandbox ─▶ 9:16 preview + voice + captions
                                       │
                                       ▼
      export (canvas + audio recording) ─▶ Supabase Storage ─▶ live stage (Realtime)
```

- **Instant preview:** the script plays right away with simple keyword-based staging. AI scenes replace it one by one as they arrive (streamed as NDJSON).
- **Scenes are code, not video:** each scene is a small JS program against a fixed actor API (walk, cheer, faint, say, signs, confetti, cameras). It runs with a seed, so it replays the same way every time. Unsafe code is rejected, and a failed scene falls back to simple staging.
- **Voice:** OpenAI TTS for narration, then Whisper word timestamps drive the captions and the length of each scene.

## Features

- **Script:** one line in, a 4–7 line script out. Edit any line before making scenes.
- **Scene editor:**
  - Write a direction and remake only that scene with AI.
  - Change speech bubbles, name tags, signs, faces and camera instantly, without AI.
  - Undo up to 10 steps per scene; deleting a scene can be undone from the toast.
- **Export:** records the short from the start at 720×1280, with captions burned in plus voice and background music (mp4, or webm where mp4 isn't supported).
- **Publish & stage:**
  - Publishing uploads the video and saves the scenes.
  - `/stage` plays the newest short big, lists the rest, and shows new posts the moment they land.
  - It also shows how many people have the stage open.
- **English first, Korean included:** UI, captions, in-world signs and the sample short all switch language.

## Supabase

| Feature | What it does here |
|---|---|
| Auth | Anonymous sign-in on first use, plus email/password and GitHub. AI routes require a session. |
| Postgres + RLS | `videos`, `shots`, `usage`. Only the owner sees drafts and scene code; anyone can read published videos. |
| Storage | `renders` (public mp4s) and `voices` (private), with owner-folder policies. |
| Realtime | `postgres_changes` on `videos` feeds the stage; Presence counts viewers. |
| RPC | `add_usage` (service role only) tracks AI spend for daily per-user and total limits. |

Schema: [`supabase/migrations/20261210000000_init.sql`](supabase/migrations/20261210000000_init.sql)

## Stack

Next.js 16 (App Router), React 19, Tailwind CSS 4, shadcn/ui, Supabase (`@supabase/ssr`), three.js r128, OpenAI (`gpt-5.4` for script and scenes, `gpt-4o-mini-tts` for voice, `whisper-1` for word timing).

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in the values
npm run dev
```

| Variable | Needed for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable (anon) key |
| `OPENAI_API_KEY` | script, scenes and voice |
| `SUPABASE_SERVICE_ROLE_KEY` | optional: store AI usage in the database (otherwise it's counted in memory) |
| `OPENAI_MODEL`, `OPENAI_REASONING` | optional: scene model (default `gpt-5.4`) and reasoning effort (default `low`) |

Then:
1. Run the migration in the Supabase SQL editor.
2. Turn on anonymous sign-ins in Authentication settings.

## Project layout

```
app/                 pages (/, /stage, /auth/*) and API routes (/api/script, /api/scenes, /api/voice)
components/          home, scene list, player, export panel, stage feed
lib/engine/          three.js engine, sample short
lib/ai/              prompts, OpenAI calls, auth + spend guard
lib/editor.ts        text/face/camera fields inside scene code, undo
lib/recorder.ts      canvas + audio recording
lib/publish.ts       Storage upload + database rows
supabase/migrations  schema, RLS, storage policies
docs/                planning notes (Korean)
```

---

## 한국어

**한 줄만 쓰면 블록 세로 쇼츠가 나와. 장면 하나씩 고치면 돼.**

- 한 줄 아이디어를 넣으면 AI가 4–7줄 대본을 쓰고, 줄마다 장면 코드를 짜.
- 브라우저의 three.js 엔진이 그 코드를 9:16 화면으로 재생해. 목소리와 한 단어씩 뜨는 자막도 같이 나와.
- 마음에 안 드는 장면은 그 장면만 고쳐:
  - 연출을 적고 AI로 다시 만들 수 있어.
  - 말풍선·표정·카메라는 AI 없이 바로 바꿔.
- 영상으로 내보내 무대(`/stage`)에 올리면 모두의 화면에 실시간으로 떠.
- 화면 오른쪽 위에서 한국어로 바꿀 수 있어. 기획 문서는 [`docs/`](docs/)에 있어.
