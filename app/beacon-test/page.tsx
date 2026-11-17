"use client"

// app/beacon-test/page.tsx (PREVIEW ONLY: applied only with APPLY.sh --with-test-page; DELETE before merging to production).
// Real-device test: open this page on a preview, tap a button, and the row appears in the Blobs store.

import { useState } from "react"

export default function BeaconTest() {
  const [armed, setArmed] = useState(false)
  if (armed) throw new Error("beacon-test render error token=abc123def456ghi789jkl012 test@example.com")
  return (
    <main style={{ padding: "2rem", fontFamily: "system-ui, sans-serif" }}>
      <h1>Beacon test (preview only)</h1>
      <p>Open this with a query string such as <code>?token=SHOULDNEVERLEAVE1234567890</code> to prove it is stripped.</p>
      <button style={{ display: "block", margin: "1rem 0", padding: "1rem" }} onClick={() => { throw new Error("beacon-test click error") }}>
        1. Throw an event-handler error
      </button>
      <button style={{ display: "block", margin: "1rem 0", padding: "1rem" }} onClick={() => Promise.reject(new Error("beacon-test unhandled rejection"))}>
        2. Reject a promise
      </button>
      <button style={{ display: "block", margin: "1rem 0", padding: "1rem" }} onClick={() => setArmed(true)}>
        3. Crash the render (shows the error page)
      </button>
    </main>
  )
}
