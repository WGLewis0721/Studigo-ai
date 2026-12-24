import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackLibrary } from "@/components/pack/PackLibrary";
import { programFlag } from "@/lib/program-flags";

export const metadata: Metadata = {
  title: "Study pack | Studigo",
  description: "Open a saved study pack on this device, with no internet needed."
};

/** Read when asked for, so the flag decides at run time and not at build time. */
export const dynamic = "force-dynamic";

export default function PackPage() {
  if (!programFlag("STUDIGO_GROWN_UPS")) notFound();
  return (
    <main className="pack">
      <header className="pack-header">
        <p className="pack-eyebrow">Studigo</p>
        <h1 className="pack-page-title">Study packs</h1>
        <p className="pack-lede">Everything here is saved on this device only. Signing out removes it.</p>
      </header>
      <PackLibrary />
    </main>
  );
}
