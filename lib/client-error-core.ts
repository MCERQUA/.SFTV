// lib/client-error-core.ts  (STAGED, not deployed)
// Pure logic for the sprayfoamtv client error beacon: scrub, payload, server validation,
// rate limiter, and the browser-side beacon state machine. No React, no Next, no network
// of its own: transports are injected, so every rule here is unit-testable with Node.
// Only erasable TypeScript syntax is used (no enums / namespaces / parameter properties).

export const LIMITS = {
  message: 300,
  stack: 2048,
  stackFrames: 12,
  path: 200,
  ua: 256, // full user-agent string is kept (host 367 5g); 256 is a safety bound, not a reduction
  build: 16,
  body: 4096,
  perLoad: 3,
  minGapMs: 10_000,
  failuresBeforeDisable: 3,
} as const

export type Payload = {
  message: string
  stack: string
  path: string
  ua: string
  build: string
  n: number
}

const ALLOWED_KEYS = ["message", "stack", "path", "ua", "build", "n"]

// ---------------------------------------------------------------- scrub

/** One URL (absolute or relative): keep origin+pathname only. Query and hash are dropped. */
export function scrubUrl(input: string): string {
  const s = String(input)
  try {
    const u = new URL(s, "http://relative.invalid")
    const relative = u.origin === "http://relative.invalid" && !/^[a-z][a-z0-9+.-]*:/i.test(s)
    return relative ? u.pathname : u.origin + u.pathname
  } catch {
    const cut = s.search(/[?#]/)
    return cut === -1 ? s : s.slice(0, cut)
  }
}

const URL_IN_TEXT = /\bhttps?:\/\/[^\s)"'<>]+/gi

function stripUrlsInText(text: string): string {
  return text.replace(URL_IN_TEXT, (m) => {
    // a stack frame like  https://h/a.js?v=1:12:5  ends in :line:col; keep that suffix
    const m2 = m.match(/^(.*?)(:\d+:\d+)$/)
    const core = m2 ? m2[1] : m
    const suffix = m2 ? m2[2] : ""
    return scrubUrl(core) + suffix
  })
}

const REDACT = "[redacted]"
const RULES: Array<[RegExp, string]> = [
  [/\b[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, REDACT], // JWT shape
  [/\bBearer\s+\S+/gi, "Bearer " + REDACT],
  [/\b(token|key|sig|exp|secret|password|passwd|auth|api[_-]?key|access[_-]?token)=[^\s&"')]*/gi, "$1=" + REDACT],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, REDACT], // e-mail
  [/(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g, REDACT], // phone with separators
  [/\b\d{10,}\b/g, REDACT], // long digit runs (phone without separators, ids)
  [/[A-Za-z0-9_-]{24,}/g, REDACT], // any 24+ character token-like run
]

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max)
}

/** Free text (message): URLs reduced, secrets redacted, truncated. */
export function scrubText(input: string, max: number): string {
  let s = stripUrlsInText(String(input))
  for (const [re, rep] of RULES) s = s.replace(re, rep)
  return truncate(s, max)
}

/** Stack: first 12 lines, bare `?query` before :line:col removed, URLs reduced, redacted, 2 KB cap. */
export function scrubStack(input: string): string {
  const lines = String(input).split("\n").slice(0, LIMITS.stackFrames)
  const cleaned = lines.map((l) => scrubText(l.replace(/\?[^\s):]*(?=(:\d+){0,2}\)?\s*$)/, ""), 400))
  return truncate(cleaned.join("\n"), LIMITS.stack)
}

// ---------------------------------------------------------------- payload

/**
 * Build the ONE payload shape. Reads only the six named fields (nothing else on the input object is
 * ever touched: no cookie, no referrer). Returns null if scrubbing throws or the body cannot be made
 * to fit the 4 KB cap.
 */
export function buildPayload(input: any): Payload | null {
  try {
    const p: Payload = {
      message: scrubText(input.message ?? "", LIMITS.message),
      stack: scrubStack(input.stack ?? ""),
      path: truncate(scrubUrl(String(input.path ?? "/")), LIMITS.path),
      ua: truncate(String(input.ua ?? ""), LIMITS.ua),
      build: truncate(String(input.build ?? ""), LIMITS.build).replace(/[^A-Za-z0-9._-]/g, ""),
      n: Number.isInteger(input.n) ? input.n : 1,
    }
    // shrink the stack, then the message, until the serialized body fits
    while (JSON.stringify(p).length > LIMITS.body && p.stack.length > 0) p.stack = p.stack.slice(0, Math.floor(p.stack.length / 2))
    while (JSON.stringify(p).length > LIMITS.body && p.message.length > 40) p.message = p.message.slice(0, Math.floor(p.message.length / 2))
    return JSON.stringify(p).length <= LIMITS.body ? p : null
  } catch {
    return null
  }
}

/** Server side: strict shape check, then the SAME scrub again. Returns null for anything off-spec. */
export function validateServerBody(text: string): Payload | null {
  try {
    if (typeof text !== "string" || text.length > LIMITS.body) return null
    const o = JSON.parse(text)
    if (o === null || typeof o !== "object" || Array.isArray(o)) return null
    const keys = Object.keys(o)
    if (keys.some((k) => !ALLOWED_KEYS.includes(k))) return null
    for (const k of ["message", "stack", "path", "ua", "build"]) if (typeof o[k] !== "string") return null
    if (!Number.isInteger(o.n) || o.n < 1 || o.n > LIMITS.perLoad) return null
    return buildPayload(o)
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- limiter (best effort)

/**
 * In-memory limiter. On serverless this is PER INSTANCE and resets on a cold start: it is a
 * best-effort brake, not a global guarantee (the proposal says so). Memory is bounded.
 */
export function createLimiter(opts: { perMin: number; perHour: number; now: () => number }) {
  const per = new Map<string, { start: number; count: number }>()
  let gStart = opts.now()
  let gCount = 0
  return {
    allow(key: string): boolean {
      const t = opts.now()
      if (t - gStart >= 3_600_000) { gStart = t; gCount = 0 }
      if (gCount >= opts.perHour) return false
      let e = per.get(key)
      if (!e || t - e.start >= 60_000) {
        if (per.size >= 1000) per.clear()
        e = { start: t, count: 0 }
        per.set(key, e)
      }
      if (e.count >= opts.perMin) return false
      e.count++
      gCount++
      return true
    },
    size(): number {
      return per.size
    },
  }
}

// ---------------------------------------------------------------- browser beacon state machine

export function fnv1a(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export type BeaconDeps = {
  url: string
  build: string
  now: () => number
  getPath: () => string
  getUa: () => string
  sendBeacon?: (url: string, data: Blob) => boolean
  fetchFn?: (url: string, init: any) => Promise<unknown>
  [extra: string]: unknown // tests pass trap objects (document, localStorage) that must never be touched
}

/** Everything a failure could do to the page is swallowed here. report() never throws. */
export function createBeacon(deps: BeaconDeps) {
  let sent = 0
  let failures = 0
  let isDisabled = false
  let lastSend = -Infinity
  let busy = false
  const seen = new Set<number>()

  const fail = () => {
    failures++
    if (failures >= LIMITS.failuresBeforeDisable) isDisabled = true
  }

  const deliver = (json: string) => {
    try {
      if (deps.sendBeacon && deps.sendBeacon(deps.url, new Blob([json], { type: "text/plain" }))) return
    } catch {
      /* fall through to fetch */
    }
    try {
      if (!deps.fetchFn) return fail()
      const r = deps.fetchFn(deps.url, { method: "POST", keepalive: true, credentials: "omit", body: json })
      if (r && typeof (r as Promise<unknown>).catch === "function") (r as Promise<unknown>).catch(fail)
    } catch {
      fail()
    }
  }

  return {
    report(err: unknown): void {
      if (isDisabled || busy) return
      busy = true
      try {
        let message = ""
        let stack = ""
        if (typeof err === "string") message = err
        else if (err && typeof err === "object") {
          const o = err as { message?: unknown; stack?: unknown }
          message = typeof o.message === "string" ? o.message : ""
          stack = typeof o.stack === "string" ? o.stack : ""
        }
        const firstFrame = stack.split("\n")[1] ?? ""
        const h = fnv1a(message + "|" + firstFrame)
        if (seen.has(h)) return
        if (sent >= LIMITS.perLoad) return
        const t = deps.now()
        if (sent > 0 && t - lastSend < LIMITS.minGapMs) return
        const payload = buildPayload({ message, stack, path: deps.getPath(), ua: deps.getUa(), build: deps.build, n: sent + 1 })
        if (!payload) return
        seen.add(h)
        sent++
        lastSend = t
        deliver(JSON.stringify(payload))
      } catch {
        /* never let the reporter hurt the page */
      } finally {
        busy = false
      }
    },
    disabled(): boolean {
      return isDisabled
    },
  }
}
