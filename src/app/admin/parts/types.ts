import type { MarketRow, SwanInfo } from "@/components/ui";

export interface LeaderRow {
  rank: number;
  tied: boolean;
  teamId: number;
  name: string;
  portfolioNo: number | null;
  active: boolean;
  value: string;
  cash: string;
  holdings: string;
  startValue: string;
  change: string;
  profit: string;
  after1: string | null;
  after2: string | null;
  final: string | null;
  trades: number;
}

export interface AdminCore {
  version: number;
  settings: {
    eventName: string;
    circuitPct: string;
    circuitBase: number;
    newsWeight: string;
    tradingWeight: string;
    minPriceSettingValue: string;
    positionLimitPct: string;
    equityDesksShared: boolean;
    startingValue: string;
    phaseMinutes: number;
    currentPhase: number;
    competitionStatus: "setup" | "live" | "finished";
    tradingLocked: boolean;
    leaderboardVisible: boolean;
    tickerShowsTeams: boolean;
    tieOrder: number[];
  };
  phase: { no: number; status: string; secondsLeft: number | null };
  phases: { no: number; status: string; newsReleasedAt: string | null; tradingStartedAt: string | null; closedAt: string | null; completedAt: string | null }[];
  swans: {
    phase: number;
    name: string;
    readAloud: string;
    realEvent: string;
    source: string;
    status: "not_fired" | "armed" | "fired";
    firedAt: string | null;
    firedBy: string | null;
    cutoff: { A: number; B: number; C: number } | null;
    impacts: Record<string, string>;
  }[];
  desks: { code: string; name: string; lastTicket: number; trades: number; rejected: number }[];
  market: (MarketRow & { desk: string; positionLimit: number })[];
  proposed: {
    assetId: number;
    opening: string;
    impact: string;
    reference: string;
    lastTraded: string;
    tradingMove: string;
    newsEffect: string;
    newsPrice: string;
    suggestedNext: string;
    priceSettingTrades: number;
  }[];
  phaseAssets: { phase: number; assetId: number; opening: string; reference: string; running: string; impact: string; validTrades: number; lotsTraded: number; suggestedNext: string | null; confirmedNext: string | null }[];
  swan: SwanInfo | null;
  leaderboard: LeaderRow[];
  teams: { id: number; name: string; portfolioNo: number | null; active: boolean; loginCode: string; loginEnabled: boolean; lockedUntil: string | null }[];
}
