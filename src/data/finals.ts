// Reference data of Dalal Street Cry Round 2 (Finals), taken from Round2_Model.xlsx (Assets, Teams, Black Swan
// sheets) and Finals_Team_Portfolio_Cards.pdf. The 2 sources agree to the paisa.
import type { DeskCode } from "../lib/engine/types";

export interface AssetSeed {
  id: number;
  name: string;
  fullName: string;
  code: string;
  desk: DeskCode;
  deskPosition: number;
  sector: string;
  quoteUnit: string; // "₹ per share"
  unitsPerLot: string;
  lotLabel: string;
  phase1Opening: string;
  openingSource: string;
}

/** Real companies behind the game names (Finals content pack). Used to upgrade a database that still has the real names. */
export const REAL_NAMES: Record<number, { name: string; fullName: string }> = {
  1: { name: "Reliance Industries", fullName: "Reliance Industries Limited" },
  2: { name: "Infosys", fullName: "Infosys Limited" },
  3: { name: "Hindustan Unilever", fullName: "Hindustan Unilever Limited" },
  4: { name: "Sun Pharmaceutical", fullName: "Sun Pharmaceutical Industries Limited" },
  5: { name: "Larsen and Toubro", fullName: "Larsen and Toubro Limited" },
  6: { name: "Mahindra and Mahindra", fullName: "Mahindra and Mahindra Limited" },
};

export const ASSETS: AssetSeed[] = [
  { id: 1, name: "Dilliance Industries", fullName: "Dilliance Industries Limited", code: "RELIANCE", desk: "A", deskPosition: 1, sector: "Energy, telecom and retail", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "1311.00", openingSource: "National Stock Exchange of India close, 4 November 2026 (Upstox)" },
  { id: 2, name: "InfoBhai Systems", fullName: "InfoBhai Systems Limited", code: "INFOSYS", desk: "A", deskPosition: 2, sector: "Information technology services", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "1128.20", openingSource: "National Stock Exchange of India close, 4 November 2026 (Upstox)" },
  { id: 3, name: "Hindustan Funilever", fullName: "Hindustan Funilever Limited", code: "HINDUNILVR", desk: "A", deskPosition: 3, sector: "Fast-moving consumer goods", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "1977.10", openingSource: "National Stock Exchange of India price at 15:59, 4 November 2026 (Upstox)" },
  { id: 4, name: "Dhoop Pharmaceuticals", fullName: "Dhoop Pharmaceuticals Limited", code: "SUNPHARMA", desk: "B", deskPosition: 1, sector: "Pharmaceuticals", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "1773.40", openingSource: "National Stock Exchange of India close, 4 November 2026 (Upstox)" },
  { id: 5, name: "Larsen and Tubelight", fullName: "Larsen and Tubelight Limited", code: "LT", desk: "B", deskPosition: 2, sector: "Engineering and infrastructure", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "3944.40", openingSource: "National Stock Exchange of India close, 4 November 2026 (Upstox)" },
  { id: 6, name: "Mehnga and Mehnga Motors", fullName: "Mehnga and Mehnga Motors Limited", code: "M&M", desk: "B", deskPosition: 3, sector: "Automobiles and farm equipment", quoteUnit: "₹ per share", unitsPerLot: "1", lotLabel: "1 lot = 1 share", phase1Opening: "2961.90", openingSource: "National Stock Exchange of India close, 4 November 2026 (Upstox)" },
  { id: 7, name: "Gold", fullName: "Gold", code: "GOLD", desk: "C", deskPosition: 1, sector: "Precious metal", quoteUnit: "₹ per 10 grams", unitsPerLot: "0.1", lotLabel: "1 lot = 1 gram", phase1Opening: "143234.00", openingSource: "Multi Commodity Exchange of India, December 2026 contract, close 4 November 2026 (Way2Wealth daily report)" },
  { id: 8, name: "Silver", fullName: "Silver", code: "SILVER", desk: "C", deskPosition: 2, sector: "Precious and industrial metal", quoteUnit: "₹ per kilogram", unitsPerLot: "0.1", lotLabel: "1 lot = 100 grams", phase1Opening: "187735.00", openingSource: "Multi Commodity Exchange of India, December 2026 contract, close 4 November 2026 (Way2Wealth daily report)" },
  { id: 9, name: "Crude Oil", fullName: "Crude Oil", code: "CRUDEOIL", desk: "C", deskPosition: 3, sector: "Energy", quoteUnit: "₹ per barrel", unitsPerLot: "1", lotLabel: "1 lot = 1 barrel", phase1Opening: "8364.00", openingSource: "Multi Commodity Exchange of India, November 2026 contract, close 4 November 2026 (Way2Wealth daily report)" },
  { id: 10, name: "Copper", fullName: "Copper", code: "COPPER", desk: "C", deskPosition: 4, sector: "Industrial metal", quoteUnit: "₹ per kilogram", unitsPerLot: "10", lotLabel: "1 lot = 10 kilograms", phase1Opening: "1368.05", openingSource: "Multi Commodity Exchange of India, November 2026 contract, close 4 November 2026 (Way2Wealth daily report)" },
];

export interface PortfolioSeed {
  portfolioNo: number;
  cash: string;
  lots: number[]; // in asset order 1 to 10
}

export const PORTFOLIOS: PortfolioSeed[] = [
  { portfolioNo: 1, cash: "295723.70", lots: [120, 106, 71, 0, 0, 0, 0, 8, 0, 10] },
  { portfolioNo: 2, cash: "298069.30", lots: [122, 136, 0, 0, 28, 0, 7, 0, 0, 13] },
  { portfolioNo: 3, cash: "295787.10", lots: [92, 138, 0, 0, 37, 0, 0, 7, 18, 0] },
  { portfolioNo: 4, cash: "298488.60", lots: [160, 0, 64, 47, 0, 0, 8, 0, 20, 0] },
  { portfolioNo: 5, cash: "300027.80", lots: [118, 0, 69, 73, 0, 0, 9, 0, 0, 11] },
  { portfolioNo: 6, cash: "303105.20", lots: [96, 0, 92, 64, 0, 0, 0, 8, 15, 0] },
  { portfolioNo: 7, cash: "304457.20", lots: [66, 0, 0, 98, 41, 0, 8, 0, 19, 0] },
  { portfolioNo: 8, cash: "295301.70", lots: [0, 76, 71, 0, 0, 65, 0, 9, 14, 0] },
  { portfolioNo: 9, cash: "300277.60", lots: [0, 102, 71, 0, 0, 56, 0, 9, 0, 8] },
  { portfolioNo: 10, cash: "302065.90", lots: [0, 101, 0, 70, 46, 0, 0, 9, 0, 8] },
  { portfolioNo: 11, cash: "299164.80", lots: [0, 126, 0, 0, 25, 61, 9, 0, 0, 11] },
  { portfolioNo: 12, cash: "304241.60", lots: [0, 138, 0, 0, 37, 40, 0, 8, 15, 0] },
  { portfolioNo: 13, cash: "296691.10", lots: [0, 0, 65, 66, 0, 60, 10, 0, 0, 10] },
  { portfolioNo: 14, cash: "298569.20", lots: [0, 0, 91, 64, 0, 44, 0, 9, 13, 0] },
  { portfolioNo: 15, cash: "295325.90", lots: [0, 0, 0, 99, 37, 33, 10, 0, 17, 0] },
];

export const DEFAULT_RULES = {
  circuitPct: "0.15", // set by the organiser on 26 November 2026; the workbook default is 10%
  circuitBase: 1 as 1 | 2,
  newsWeight: "0.5",
  tradingWeight: "0.5",
  minPriceSettingValue: "0",
  positionLimitPct: "0.35",
  startingValue: "1000000",
};
