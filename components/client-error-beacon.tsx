"use client"

// components/client-error-beacon.tsx (STAGED, not deployed)
// Wires the pure core (lib/client-error-core.ts) to the browser. Mounted once in app/layout.tsx.
// Reports only: message, stack, path (no query), user agent, build id, a per-load counter. No cookies.

import { useEffect } from "react"
import { createBeacon } from "@/lib/client-error-core"

let singleton: ReturnType<typeof createBeacon> | null = null

function getBeacon() {
  if (typeof window === "undefined") return null
  if (!singleton) {
    singleton = createBeacon({
      url: "/api/client-error", // same origin: no CORS, no third-party URL ships to browsers
      build: process.env.NEXT_PUBLIC_BUILD_ID || "dev",
      now: () => Date.now(),
      getPath: () => window.location.pathname,
      getUa: () => navigator.userAgent,
      sendBeacon: typeof navigator.sendBeacon === "function" ? (u, d) => navigator.sendBeacon(u, d) : undefined,
      fetchFn: (u, i) => fetch(u, i),
    })
  }
  return singleton
}

/** Used by app/global-error.tsx (which replaces the root layout, so the listeners below are not mounted there). */
export function reportClientError(err: unknown): void {
  try {
    getBeacon()?.report(err)
  } catch {
    /* the beacon must never hurt the page */
  }
}

export function ClientErrorBeacon() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => reportClientError(e.error ?? e.message)
    const onRejection = (e: PromiseRejectionEvent) => reportClientError(e.reason)
    window.addEventListener("error", onError)
    window.addEventListener("unhandledrejection", onRejection)
    return () => {
      window.removeEventListener("error", onError)
      window.removeEventListener("unhandledrejection", onRejection)
    }
  }, [])
  return null
}
