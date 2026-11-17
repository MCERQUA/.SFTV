import { Header } from "@/components/header"
import { Footer } from "@/components/footer"

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-12">
        <h1 className="mb-8 text-4xl font-bold">Privacy Policy</h1>
        <p>Your privacy is important to us at SprayFoam TV.</p>
        <p className="mt-4">When something breaks on this site, your browser may send us a short error report. It says what went wrong, which page you were on (without anything after a ? or #), what browser and device you use, and the site version. It contains no cookies and no personal information.</p>
      </main>
      <Footer />
    </div>
  )
}