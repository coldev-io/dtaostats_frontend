"use client";
import { ColumnGuide } from "@/components/ColumnGuide";
import { Dashboard } from "@/components/Dashboard";
import { Header } from "@/components/Header";
import { useStats } from "@/lib/useStats";

function Loading() {
  return (
    <div aria-live="polite" className="pt-7">
      <p className="sr-only">Loading subnet data…</p>
      <div className="h-3 w-40 animate-pulse rounded bg-panel2" />
      <div className="mt-3 h-8 w-[min(520px,90%)] animate-pulse rounded bg-panel2" />
      <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded border border-line bg-line sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[86px] bg-panel" />
        ))}
      </div>
      <div className="mt-6 h-[420px] animate-pulse rounded border border-line bg-panel" />
    </div>
  );
}

function LoadError() {
  return (
    <p role="status" className="mt-6 rounded-lg border border-down/35 bg-down/10 px-3.5 py-2.5 text-down">
      Subnet data couldn&apos;t be loaded right now. Please refresh in a minute.
    </p>
  );
}

export default function Home() {
  const state = useStats();
  return (
    <>
      <Header />
      <main id="main" className="wrap">
        {state.status === "loading" && <Loading />}
        {state.status === "error" && <LoadError />}
        {state.status === "ready" && <Dashboard data={state.data} />}
        <ColumnGuide />
      </main>
      <footer className="wrap pb-8 text-[13px] text-muted">
        <p>
          The information shown here does not constitute financial advice and may contain errors. Use at your own risk and do your
          own research. For exact calculations use the full-precision numbers in the{" "}
          <a className="text-muted underline" href="https://dtaostats.io/dtaostats.csv" target="_blank" rel="noopener">CSV</a> or{" "}
          <a className="text-muted underline" href="https://dtaostats.io/dtaostats.json" target="_blank" rel="noopener">JSON</a> from
          dtaostats.io.
        </p>
      </footer>
    </>
  );
}
