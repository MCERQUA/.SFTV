"use client"

// app/global-error.tsx (STAGED, not deployed). Shown only when the ROOT layout itself crashes.
// Fallback copy is a DRAFT for host's approval before merge (host 367 5h).

import { useEffect } from "react"
import { reportClientError } from "@/components/client-error-beacon"

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportClientError(error)
  }, [error])

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fff", color: "#111" }}>
        <main style={{ maxWidth: 480, margin: "0 auto", padding: "4rem 1.5rem", textAlign: "center" }}>
          <h1 style={{ fontSize: "1.5rem", marginBottom: "0.75rem" }}>Sorry, this page did not load</h1>
          <p style={{ marginBottom: "1.5rem" }}>We are sorry about that. Please reload the page.</p>
          <button
            onClick={() => { try { window.location.reload() } catch { reset() } }}
            style={{ padding: "0.6rem 1.2rem", fontSize: "1rem", border: "1px solid #111", background: "#fff", cursor: "pointer" }}
          >
            Reload page
          </button>
        </main>
      </body>
    </html>
  )
}
