// app/api/client-error/route.ts (STAGED, not deployed)
// Same-origin receiver, deployed by the Next runtime as a Netlify function (host 367 5a: NOT a VPS endpoint).
// Always answers 204 (the browser never learns anything). Never logs the payload. Validates, re-scrubs,
// rate-limits (best effort), and writes ONE record per distinct error per day to a Netlify Blobs store.

import crypto from "crypto"
import { validateServerBody, createLimiter, LIMITS } from "@/lib/client-error-core"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const done = () => new Response(null, { status: 204 })

// Per-instance only (serverless): a best-effort brake with starting values from host (367 5e).
const limiter = createLimiter({ perMin: 20, perHour: 300, now: () => Date.now() })
// Random salt lives only in this instance's memory: a source address is hashed with it, never stored or logged.
const SALT = crypto.randomBytes(16).toString("hex")

async function readCapped(req: Request): Promise<string | null> {
  const declared = Number(req.headers.get("content-length") ?? "0")
  if (declared > LIMITS.body) return null
  if (!req.body) return ""
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done: end, value } = await reader.read()
    if (end) break
    total += value.byteLength
    if (total > LIMITS.body) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

export async function POST(req: Request) {
  try {
    const text = await readCapped(req)
    if (text === null) return done()
    const payload = validateServerBody(text)
    if (!payload) return done()

    const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim()
    const source = crypto.createHash("sha256").update(SALT + ip).digest("hex").slice(0, 16)
    if (!limiter.allow(source)) return done()

    const firstFrame = payload.stack.split("\n")[1] ?? ""
    const hash = crypto.createHash("sha256").update(payload.message + "|" + firstFrame + "|" + payload.build).digest("hex").slice(0, 16)
    const nowIso = new Date().toISOString()
    const day = nowIso.slice(0, 10)

    const { getStore } = await import("@netlify/blobs")
    const store = getStore("client-errors")
    const key = `day/${day}/${hash}`
    // read-modify-write is not atomic: counts are best effort (two simultaneous hits may count once)
    const prev = (await store.get(key, { type: "json" })) as { count?: number; ts_first?: string } | null
    await store.setJSON(key, {
      ts_first: prev?.ts_first ?? nowIso,
      ts_last: nowIso,
      count: (prev?.count ?? 0) + 1,
      ...payload,
    })
    await store.setJSON("summary/latest", { ts: nowIso, day, hash, build: payload.build, path: payload.path })
  } catch {
    // swallow: text-free message so no payload can leak into logs
    console.error("client-error: write failed")
  }
  return done()
}

export async function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } })
}
