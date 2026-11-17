import type React from "react"
import type { Metadata } from "next"
import { GeistSans } from "geist/font/sans"
import { GeistMono } from "geist/font/mono"
import { Suspense } from "react"
import "./globals.css"
import { ClientErrorBeacon } from "@/components/client-error-beacon"

export const metadata: Metadata = {
  title: "SprayFoam TV - 24/7 Livestream for Spray Foam Professionals",
  description: "Watch live broadcasts, on-demand shows, and expert tutorials for the spray foam insulation industry",
  generator: "v0.app",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className={`font-sans ${GeistSans.variable} ${GeistMono.variable}`}>
        <Suspense fallback={null}>{children}</Suspense>
        <ClientErrorBeacon />
      </body>
    </html>
  )
}
