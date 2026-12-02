// Server-side only: reads dtaostats.io (its CSV, its JSON and the flags shown on its page)
// and combines them into one object that parse() understands.
// dtaostats.io sends no CORS headers, so a browser cannot read it directly; the /api/stats route does.

const BASE = "https://dtaostats.io";

type Row = Record<string, unknown>;

const ENT: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };
const unescape = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (_, k: string) => ENT[k]);

function conv(v: string): unknown {
  if (v === "True" || v === "False") return v === "True";
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : v;
}

function parseCsv(text: string): Row[] {
  const lines = text.trim().split(/\r?\n/);
  const head = (lines.shift() ?? "").split(",");
  return lines.map((l) => {
    const cells = l.split(",");
    const row: Row = {};
    head.forEach((h, i) => {
      row[h] = conv(cells[i] ?? "");
    });
    return row;
  });
}

function parsePage(html: string) {
  const marks: Record<number, Row> = {};
  for (const m of html.matchAll(/<i id="sn(\d+)"[^>]*>([\s\S]*?)<\/i>/g)) {
    const sn = Number(m[1]);
    const body = m[2];
    const info: Row = {};
    const head = /<a href="#sn\d+">\s*\d+<\/a>([\s\S]*?)<a href="https:\/\/taostats/.exec(body);
    const u = head && /<u title="([^"]*)">([^<]*)<\/u>/.exec(head[1]);
    if (u) {
      const sign = unescape(u[2]);
      info.dereg_flag = sign.includes("💀") ? "risk" : sign.trim() === "+" ? "takeover" : "other";
      info.dereg_note = unescape(u[1]);
    }
    const text = unescape(body.replace(/<[^>]+>/g, " "));
    const prices = [...text.matchAll(/([\d.]+)\s*mτ\/α/g)];
    if (prices.length >= 2) info.moving_price = Number(prices[1][1]) / 1000;
    marks[sn] = info;
  }
  const network: Record<string, number | null> = {};
  const foot = /<b>block #(\d+): ([\s\S]*?)<\/b>/.exec(html);
  if (foot) {
    const g = (re: RegExp) => {
      const r = re.exec(foot[2]);
      return r ? Number(r[1]) : null;
    };
    network.emission_per_block = g(/emission ([\d.]+) τ\/block/);
    network.root_selling_per_block = g(/root selling ([\d.]+) τ\/block/);
    network.burned_per_block = g(/([\d.]+) τ\/block burned/);
    network.locked_increase_per_block = g(/([\d.]+) τ\/block increase/);
  }
  return { marks, network };
}

async function get(path: string): Promise<Response> {
  const r = await fetch(`${BASE}${path}`, { next: { revalidate: 300 } });
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r;
}

export async function fetchDtaostats() {
  const [csvR, jsonR, pageR] = await Promise.all([
    get("/dtaostats.csv"),
    get("/dtaostats.json"),
    get("/").catch(() => null),
  ]);
  const rows = parseCsv(await csvR.text());
  const src = (await jsonR.json()) as Record<string, Row> & { time?: number; block?: number };
  const { marks, network } = pageR ? parsePage(await pageR.text()) : { marks: {}, network: {} };
  if (!rows.length || rows[0].sn == null) throw new Error("CSV had no subnet rows");
  const subnets = rows.map((s) => {
    const j = src[`sn${s.sn}`] ?? {};
    return {
      ...s,
      trading_price: j.trading_price ?? null,
      alpha_ratio: j.alpha_ratio ?? s["alpha_in/alpha_held"] ?? null,
      ...(marks[s.sn as number] ?? {}),
    };
  });
  return { source: BASE, time: src.time, block: src.block, network, subnets };
}
