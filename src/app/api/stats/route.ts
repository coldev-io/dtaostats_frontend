// GET /api/stats: every subnet's figures from dtaostats.io, refreshed at most every 5 minutes.
// If dtaostats.io can't be reached, answers with the saved copy in data/dtaostats.json.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchDtaostats } from "@/lib/dtaostats";

export const dynamic = "force-static";
export const revalidate = 300;

export async function GET() {
  try {
    const data = await fetchDtaostats();
    return Response.json({ ...data, served: "live", fetched_at: new Date().toISOString() });
  } catch (e) {
    console.error("dtaostats.io could not be read:", e instanceof Error ? e.message : e);
    try {
      const snap = JSON.parse(await readFile(join(process.cwd(), "data", "dtaostats.json"), "utf8"));
      return Response.json({ ...snap, served: "snapshot" });
    } catch {
      return Response.json({ error: "Subnet data could not be loaded right now." }, { status: 503 });
    }
  }
}
