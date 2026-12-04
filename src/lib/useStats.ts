"use client";
import { useEffect, useState } from "react";
import { parse } from "./parse";
import type { Dataset } from "./types";

export type StatsState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: Dataset };

async function fromRoute(): Promise<Dataset> {
  const res = await fetch("/api/stats", { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return parse(await res.json());
}

/** The copy saved in data/dtaostats.json, used when the live route can't be reached (e.g. a static host). */
async function fromSnapshot(): Promise<Dataset> {
  const snap = await import("../../data/dtaostats.json");
  return parse(snap.default);
}

/** Loads every subnet's figures from this app's /api/stats route, falling back to the saved copy. */
export function useStats(): StatsState {
  const [state, setState] = useState<StatsState>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    (async () => {
      let data: Dataset;
      try {
        data = await fromRoute();
      } catch (e) {
        console.warn("Live subnet data unavailable, showing the saved copy:", e);
        try {
          data = await fromSnapshot();
        } catch {
          if (alive) setState({ status: "error" });
          return;
        }
      }
      if (alive) setState({ status: "ready", data });
    })();
    return () => {
      alive = false;
    };
  }, []);

  return state;
}
