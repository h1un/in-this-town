import "server-only"

import { createClient as createAdmin } from "@supabase/supabase-js"

import { createClient } from "@/lib/supabase/server"

// Every AI route needs a signed-in user (visitors get an anonymous sign-in) and stays under a daily limit.
export const DAILY_CENTS = 60 // about 4 shorts per person per day
export const TOTAL_CENTS = 4500 // whole event budget

const serviceKey = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ""

// Without a server key we count in memory (local development).
const memory = new Map<string, number>()
let memoryTotal = 0
const today = () => new Date().toISOString().slice(0, 10)

export class GuardError extends Error {
  constructor(
    public status: number,
    public code: "signed_out" | "daily_limit" | "budget"
  ) {
    super(code)
  }
}

export async function requireUser() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const id = data?.claims?.sub
  if (!id) throw new GuardError(401, "signed_out")
  return { id: String(id), supabase }
}

export async function checkLimit(userId: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  if (memoryTotal >= TOTAL_CENTS) throw new GuardError(429, "budget")
  let spent = memory.get(userId + today()) || 0
  if (serviceKey()) {
    // the user may read their own row (RLS), so the cookie client is enough here
    const { data } = await supabase.from("usage").select("cost_cents").eq("owner", userId).eq("day", today()).maybeSingle()
    spent = Number(data?.cost_cents || 0)
  }
  if (spent >= DAILY_CENTS) throw new GuardError(429, "daily_limit")
}

export async function addUsage(userId: string, cents: number) {
  if (!(cents > 0)) return
  memoryTotal += cents
  const k = userId + today()
  memory.set(k, (memory.get(k) || 0) + cents)
  if (!serviceKey()) return
  const admin = createAdmin(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey(), { auth: { persistSession: false } })
  await admin.rpc("add_usage", { p_owner: userId, p_cents: Math.round(cents * 1000) / 1000 })
}

export function errorResponse(e: unknown) {
  if (e instanceof GuardError) return Response.json({ error: e.code }, { status: e.status })
  const status = (e as { status?: number })?.status
  if (status === 429) return Response.json({ error: "busy" }, { status: 429 })
  console.error("[ai]", e)
  return Response.json({ error: "ai_failed" }, { status: 502 })
}
