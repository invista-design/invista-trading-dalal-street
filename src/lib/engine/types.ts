import type { Dec } from "./decimal";

export type DeskCode = "A" | "B" | "C";

export const DESK_NAMES: Record<DeskCode, string> = {
  A: "Equity Desk A",
  B: "Equity Desk B",
  C: "Commodity Desk",
};

export interface AssetDef {
  id: number; // 1 to 10, the workbook order
  name: string;
  desk: DeskCode;
  unitsPerLot: Dec; // value multiplier: 1, 0.1 or 10
}

export interface RuleSettings {
  circuitPct: Dec; // 0.15 means plus or minus 15%
  circuitBase: 1 | 2; // 1 = phase opening (or reference after a black swan), 2 = last traded price
  newsWeight: Dec;
  tradingWeight: Dec;
  minPriceSettingValue: Dec; // smallest trade value that updates the last traded price
  positionLimitPct: Dec;
  /** true: Equity Desks A and B both register all 6 stocks (the website). false or missing: each stock only at its own desk (the workbook). */
  equityDesksShared?: boolean;
}

export interface Position {
  cash: Dec;
  lots: Record<number, number>; // asset id to lots
}

export type Positions = Map<number, Position>; // team id to position

/** A slip as typed by a broker, in the order it was entered at its desk. */
export interface Slip {
  key: string; // unique id
  desk: DeskCode;
  ticket: number; // ticket number at the desk in this phase, starting at 1
  buyerId?: number | null; // undefined = left blank, null = not on the team list
  sellerId?: number | null;
  assetId?: number | null;
  lots: Dec | null;
  price: Dec | null;
  cancelled?: boolean;
}

/** Organiser correction of the last traded price of 1 asset, in sequence with the slips (website only). */
export interface PriceCorrection {
  kind: "price";
  key: string;
  assetId: number;
  price: Dec;
}

/** The moment the black swan fired, in sequence with the slips (website only; the workbook uses ticket numbers). */
export interface SwanMarker {
  kind: "swan";
  key: string;
}

export type LedgerEntry = (Slip & { kind?: "slip" }) | PriceCorrection | SwanMarker;

export interface BlackSwanState {
  fired: boolean;
  impacts: Record<number, Dec>; // asset id to impact, 0 = not hit
  cutoff: Record<DeskCode, number>; // last ticket number entered before the black swan
}

export interface PhaseInput {
  phase: number;
  assets: AssetDef[];
  settings: RuleSettings;
  opening: Record<number, Dec>; // per quote unit
  newsEffect: Record<number, Dec>;
  blackSwan: BlackSwanState | null;
  positionLimit: Record<number, number>;
  activeTeams: Set<number>;
  start: Positions;
  slips: LedgerEntry[]; // in entry order across all desks
  /**
   * "global": buyer cash is checked against the team's cash across all desks (the website).
   * "desk": cash at the start of the phase plus flows at this desk only (the workbook, used to prove the match).
   */
  cashScope: "global" | "desk";
}

export type RejectCode =
  | "INCOMPLETE"
  | "BUYER_UNKNOWN"
  | "SELLER_UNKNOWN"
  | "SAME_TEAM"
  | "ASSET_UNKNOWN"
  | "WRONG_DESK"
  | "QUANTITY"
  | "PRICE_ZERO"
  | "PRICE_DECIMALS"
  | "CIRCUIT"
  | "SELLER_LOTS"
  | "BUYER_CASH"
  | "POSITION_LIMIT";

export interface SlipResult {
  key: string;
  status: "OK" | "REJECTED" | "CANCELLED";
  code?: RejectCode;
  message: string;
  value: Dec | null;
  afterBlackSwan: boolean;
  circuitBase: Dec | null;
  low: Dec | null;
  high: Dec | null;
  setsPrice: boolean;
  sellerLotsAfter: number | null;
  buyerCashAfter: Dec | null;
  sellerCashAfter: Dec | null;
}

export interface AssetPhaseResult {
  assetId: number;
  opening: Dec;
  impact: Dec; // applied impact, 0 when not fired or not hit
  reference: Dec;
  validTrades: number;
  lotsTraded: number;
  priceSettingTrades: number; // Phase Prices column I: after the black swan only, for a hit asset
  priceSettingAll: number;
  priceSettingAfterSwan: number;
  lastTraded: Dec; // at the end of the slips processed
  tradingMove: Dec;
  newsEffect: Dec;
  newsPrice: Dec;
  suggestedNext: Dec;
}

export interface PhaseOutput {
  slips: SlipResult[];
  end: Positions;
  assets: AssetPhaseResult[];
}
