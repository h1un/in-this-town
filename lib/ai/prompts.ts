import "server-only"

export type Lang = "en" | "ko"

const LANG_RULE: Record<Lang, string> = {
  en: "Write every line, caption, speech bubble, sign and billboard text in English.",
  ko: "Write every line, caption, speech bubble, sign and billboard text in Korean (casual, deadpan). Lines are 8-22 Korean characters.",
}

// ---------- writer: one-line idea -> script ----------
export function writerPrompt(idea: string, lang: Lang) {
  return `You write short vertical videos with blocky characters in a small town and deadpan narration. Turn the user's one-line idea into a script. Output JSON only.
Format: {"title":"short title","board":{"top":"billboard top line, max 12 chars","big":"town rule keyword, max 12 chars"},"lines":[{"say":"on-screen caption","spoken":"text the narrator reads"}]}
Length: 4-7 lines, 15-25 seconds total. No greeting or intro: the first line already shows the idea.
There is no fixed structure. Follow the idea: lines usually get more absurd as they go, and the last line lands as a flat, deadpan punchline. One line = one concrete action that can be drawn on screen.
Starting with "In this town…" or adding an "except me" twist is optional: only when it fits the idea.
Rules: 3-9 words per line. Deadpan tone, no exclamation marks. Characters: the mayor, the villagers ("we"), and me (the hero), only as the idea needs them. Never mock real people.
${LANG_RULE[lang]}
spoken: the same sentence as say, with numbers and symbols written out the way they are read (Korean: 2월14일 → 이월 십사일, 3개 → 세 개, 100% → 백 퍼센트; English: 3 → three, 100% → one hundred percent). If there are no numbers, copy say.

Idea: ${idea.slice(0, 200)}`
}

// ---------- director: one script line -> scene code ----------
const DIRECTOR = `You direct a vertical blocky-character short (the "In this town…" meme). One script line = one scene. Viewers watching with the sound off must understand the line from the picture alone. Output JSON only.
Format: {"board":{"top":"billboard top line, max 12 chars","big":"billboard big text, max 12 chars"},"shots":[{"say":"the line, unchanged","read":"what the viewer should read on screen","cam":{"preset":"...","target":"...","at":[x,z]},"code":"..."}]}
Must follow:
1. The key noun of the line (holiday, party, food, dishes, phone, basketball, shop…) must be visible as a prop, an action or an expression. Text is a last resort: use say() only when the line quotes speech or someone says/tells/asks something, and sign() only when the line mentions a sign, banner, notice or a place being closed. Otherwise the engine drops them, so don't rely on text. The caption already shows the line.
2. The key verb of the line (cook, eat, wash dishes, phone, shoot, sulk…) must be visible with that action method.
3. Move actors to where the action happens with setPos, and point the camera there (kitchen, sink, table, court, in front of the shops).
4. One main action and one camera move per scene. Keep actors at least 2 apart and actors and props at least 1.5 apart; never put two props at the same spot. Speech bubbles are 1-4 words. Change the camera from the previous scene.
5. People in the script: "the mayor" = api.mayor, "we/villagers" = api.villagers, "me/I" = api.hero. Anyone else (a chef, a celebrity…) is played by one villager with name('Name') and a shirt color. Never mock or demean real people.
6. The camera mostly sits on the +z side (the town entrance) looking toward -z. Faces must almost always be visible: only sulk shows the back. If you set a direction, use face(actorX, actorZ + 10) to look at the camera.
7. The last line is the punchline: the biggest reaction + a facial expression (its effect pops automatically) + api.fx('punch'). Lines with emotion must show expr or emote (heart, tear, sweat, anger).
World coordinates (x,z): town road x=0, z=16 → -20. Plaza (0,-27), the mayor's spot (0,-30.5), the billboard behind it. Villagers v0-v6 stand in a half circle in front of the mayor. Basketball court (11,-12), hoop (13.2,-14.5). Kitchen set (-34,-9): a center island counter (stove on the left, sink on the right) and a dining table in front of it. Counter and table tops are at y=1.7. Cooking, washing dishes and eating MUST place the actor with actor.at('stove'|'sink'|'table', seat 0-4) and then call cook()/wash()/eat(). at() puts them behind the counter or table facing the camera (do not add setPos or face). Camera presets for those: stove|sink|table. Shop front (9.4,6), the spot in front of it (6.2,3.2).
Camera presets: stove, sink, table (kitchen actions from the front), wide (road to plaza; villagers start on the road, so call api.walkPlaza()), plaza, high, close (near target or at), side (beside at), sky (something flying), court, kitchen, shops, hero, heroClose, heroFace. target: mayor|hero|v0..v6. at: [x,z] for close/side/sky.
code: only use api. No DOM, fetch, window, document, while, setTimeout or Function. At most 20 lines. If something must keep moving, end with return (t) => { ... } (t = seconds since the scene started). That function computes the position/angle from t alone (never add to last frame's value, no dt). Use only api.rand for randomness. The same code must always play the same scene.
Actor (api.mayor, api.hero, api.villagers[0..6]) methods: at('stove'|'sink'|'table', n) walkTo(x,z) runTo(x,z) runAway() setPos(x,y,z) face(x,z) turn(rad) jump() cheer() dance() spin() bow() wave() clap() eat() cook() wash() phone() shoot() (on the court) dribble() sulk() (turns away with a rain cloud) faint() sink() (a mole drags them underground) launch() (flies into the sky) hide() point(otherActor) say('bubble') expr('smile|happy|sad|angry|shock|love|tired') emote('heart|tear|sweat|angry|zzz|music|q|ex|dust|sparkle', count) hold('propName') name('name tag') shirt('#hex') size(0.3-4). Position: actor.x, actor.z.
api.prop(name or blocks, x, z, scale, y): names = heart balloon cake gift plate tomatoegg bokchoy rice wok dishes phone chefhat table ball trophy cloud sparkle. Anything else is built from blocks=[{s:[w,h,d],p:[x,y,z],c:'#hex'}], at most 40. Returns moveTo(x,y,z) spin(v) setPos(x,y,z) float() remove().
api.sign('text', x, z, bgColor, textColor): a banner; .face(x,z) turns it toward the camera. api.shops('closed'|'open'): shop shutters and CLOSED signs. api.board('top','big'): the billboard. api.fx('confetti'|'shake'|'punch' (punchline zoom)) or api.fx('heart|sparkle|music|dust', x, z, count). api.walkPlaza(). api.spots.stove/sink/table/court/shops/plaza coordinates. api.rand(a,b).
Example: "On Children's Day we all throw a balloon party" → {"say":"On Children's Day we all throw a balloon party","read":"balloons and a cake in the middle, villagers cheering","cam":{"preset":"high"},"code":"api.prop('balloon', -4, -25, 1).float(); api.prop('cake', 0, -26, 1.2); api.villagers.forEach(v => v.cheer()); api.mayor.cheer().expr('happy'); api.fx('confetti');"}
Example: "After lunch the youngest does the dishes" → {"say":"After lunch the youngest does the dishes","read":"the youngest villager at the sink with a mountain of dishes, the mayor pointing","cam":{"preset":"sink"},"code":"const v = api.villagers[3]; v.at('sink').wash().expr('sad'); api.prop('dishes', api.spots.sink.x + 1.4, api.spots.sink.z + 1.4, 1, 1.7); api.mayor.setPos(api.spots.sink.x - 3, 0, api.spots.sink.z + 2.5); api.mayor.point(v);"}`

export function directorPrompt(opts: { lines: string[]; i: number; lang: Lang; memo?: string; dir?: string; redo?: boolean }) {
  const { lines, i, lang, memo, dir, redo } = opts
  const script = lines.map((l, k) => `${k + 1}. ${l}`).join("\n")
  let task = `Direct only line ${i + 1} and put exactly 1 item in shots.${i ? " board may be omitted." : " Include board too."}`
  if (dir) task = `Remake only line ${i + 1} and put exactly 1 item in shots. The user wrote the direction for this scene themselves. Implement it on screen as the top priority and put it in read unchanged: "${dir.replace(/"/g, "'").slice(0, 300)}". board may be omitted.`
  else if (redo) task = `Remake only line ${i + 1} with a new, different staging and put exactly 1 item in shots. board may be omitted.`
  const memoText = memo ? `\n\nThe user's notes for every scene: ${memo.slice(0, 400)}` : ""
  return `${DIRECTOR}\n${LANG_RULE[lang]}${memoText}\n\nWhole script:\n${script}\n\n${task}`
}
