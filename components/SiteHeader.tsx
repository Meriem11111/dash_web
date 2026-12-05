"use client";

import { useSyncExternalStore } from "react";
import Link from "@/components/NavigationLink";
import ProgramsLink from "@/components/ProgramsLink";
import ThemeToggle from "@/components/ThemeToggle";
import type { Program } from "@/lib/programs";

function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}
const getHash = () => window.location.hash;
const getServerHash = () => "";

export default function SiteHeader({ active, program }: { active: "home" | "overview" | "innovations" | "dashboard" | "about" | "loading"; program?: Program }) {
  const hash = useSyncExternalStore(subscribeToHash, getHash, getServerHash);
  const programsActive = active === "home" && hash === "#programs";
  const homeActive = active === "home" && !programsActive;
  const innovationsLocked = active === "overview";
  const dashboardLocked = !!program && active !== "dashboard";
  return <header className="site-header">
    <Link className="wordmark" href="/" aria-label="CIMMYT CGIAR home">CIMMYT <span className="brand-divider">/</span> CGIAR</Link>
    <nav aria-label="Main navigation">
      <Link href="/" className={homeActive ? "nav-active" : ""} aria-current={homeActive ? "page" : undefined} onNavigate={() => {
        if (active !== "home") return;
        window.history.replaceState(null, "", "/");
        window.dispatchEvent(new Event("hashchange"));
      }}>Home</Link>
      <ProgramsLink className={programsActive ? "nav-active" : ""} ariaCurrent={programsActive ? "location" : undefined}>Programs</ProgramsLink>
      {program && <Link href={`/programs/${program.slug}`} className={active === "overview" ? "nav-active" : ""} aria-current={active === "overview" ? "page" : undefined}>Overview</Link>}
      {program && (innovationsLocked
        ? <span className="nav-disabled" role="link" aria-disabled="true" title="Use the Technological innovations button on this page to continue.">Technological innovations</span>
        : <Link href={`/innovations?program=${program.slug}`} className={active === "innovations" ? "nav-active" : ""} aria-current={active === "innovations" ? "page" : undefined}>Technological innovations</Link>)}
      {dashboardLocked
        ? <span className="nav-disabled" role="link" aria-disabled="true" title="Select studies, then use Explore in the dashboard to continue.">Dashboard</span>
        : <Link href="/dashboard" className={active === "dashboard" ? "nav-active" : ""} aria-current={active === "dashboard" ? "page" : undefined}>Dashboard</Link>}
      <Link href="/about" className={active === "about" ? "nav-active" : ""} aria-current={active === "about" ? "page" : undefined}>About &amp; methodology</Link>
    </nav>
    <ThemeToggle />
  </header>;
}
