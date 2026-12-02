export type Flag = "risk" | "takeover" | null;

export interface Subnet {
  sn: number;
  registeredAt: number | null;
  price: number | null;
  movingPrice: number | null;
  lowPrice: number | null;
  lowPct: number | null;
  eqPrice: number | null;
  taoIn: number | null;
  alphaIn: number | null;
  alphaOut: number | null;
  alphaHeld: number | null;
  alphaProtocol: number | null;
  alphaBurned: number | null;
  burnedPct: number | null;
  ratio: number | null;
  taoLocked: number | null;
  deregExcess: number | null;
  liqPrice: number | null;
  liqPct: number | null;
  rootProp: number | null;
  dpy: number | null;
  wpy: number | null;
  fpy: number | null;
  apy: number | null;
  drop1d: number | null;
  drop1w: number | null;
  drop4w: number | null;
  net4w: number | null;
  minerBurn: number | null;
  est4w: number | null;
  underwater: boolean;
  flag: Flag;
  flagNote: string;
  raw: Record<string, unknown>;
}

export type NumericKey = {
  [K in keyof Subnet]: Subnet[K] extends number | null ? K : never;
}[keyof Subnet];

export interface Network {
  time: Date | null;
  block: number | null;
  emission: number | null;
  rootSelling: number | null;
  burned: number | null;
  lockedIncrease: number | null;
  taoInTotal: number;
  taoLockedTotal: number;
  count: number;
  risk: number;
  takeover: number;
  underwater: number;
  live: boolean;
}

export interface Dataset {
  network: Network;
  subnets: Subnet[];
}

export type ViewId = "o" | "l" | "y" | "a";
export type FilterId = "all" | "risk" | "takeover" | "underwater" | "clear";
export type SortKey = NumericKey | "flag";
export interface SortState {
  key: SortKey;
  dir: 1 | -1;
}
