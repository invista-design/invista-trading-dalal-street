// Company and commodity profiles shown to teams. Written for the Finals content pack (27 November 2026).
export interface AssetProfile { what: string; moneyLabel: string; money: string[]; moves: string[]; desk: string }

export const PROFILES: Record<number, AssetProfile> = {
  "1": {
    "what": "India's largest private company by revenue. It runs 4 businesses under 1 roof: oil-to-chemicals, retail, digital services and a young clean energy arm.",
    "money": [
      "Oil-to-chemicals: it owns the world's largest single-site refining complex, at Jamnagar in Gujarat. It exports a large part of the fuel it makes.",
      "Digital services: its telecom arm is the country's largest mobile network by subscribers.",
      "Retail: the country's largest retail chain, from groceries to fashion and electronics.",
      "Oil and gas: gas fields off the east coast of India.",
      "New energy: factories for solar panels and batteries are being built."
    ],
    "moves": [
      "Refining margins and the price of crude oil",
      "Government taxes on fuel exports and on oil production",
      "Mobile plan prices and subscriber growth",
      "Large stake sales or investments in its businesses",
      "Shopping demand in India"
    ],
    "desk": "Equity Desk A",
    "moneyLabel": "How it makes money"
  },
  "2": {
    "what": "India's second-largest software services exporter, based in Bengaluru. Most of its revenue comes from large companies in North America and Europe.",
    "money": [
      "Building and running software systems for banks, retailers, manufacturers and telecom companies",
      "Moving clients to cloud platforms and helping them adopt artificial intelligence",
      "Long contracts worth hundreds of millions of dollars, often won against global rivals",
      "Engineers who work at client offices abroad, many on work visas"
    ],
    "moves": [
      "How much companies in the United States and Europe spend on technology",
      "Work visa rules in the United States",
      "The rupee against the dollar: a weaker rupee raises its rupee earnings",
      "New artificial intelligence tools that may replace some services work",
      "Trust in its management and accounts"
    ],
    "desk": "Equity Desk A",
    "moneyLabel": "How it makes money"
  },
  "3": {
    "what": "India's largest maker of everyday household and personal care products. Its parent is a global consumer goods group based in London.",
    "money": [
      "Home care: detergents, dishwash bars and liquids",
      "Beauty and personal care: soaps, shampoos, skin creams",
      "Foods and drinks: tea, coffee, ketchup and malted health drinks",
      "Sales through millions of small shops in cities and villages"
    ],
    "moves": [
      "Spending by city and village households",
      "Food prices: when food costs more, families cut back on other products",
      "Raw material costs such as palm oil and crude-based chemicals",
      "Goods and Services Tax rates on daily products",
      "Competition from smaller local brands",
      "It is seen as a defensive stock: investors often buy it when markets are nervous"
    ],
    "desk": "Equity Desk A",
    "moneyLabel": "How it makes money"
  },
  "4": {
    "what": "India's largest drug maker by revenue, based in Mumbai. It sells medicines in India and in more than 100 other countries.",
    "money": [
      "Branded medicines in India, where it has the largest market share of any drug maker",
      "Patented speciality medicines in the United States for skin, eye and cancer care",
      "Generic copies of medicines whose patents have expired, mainly in the United States",
      "Factories in India and abroad that must pass inspections by foreign drug regulators"
    ],
    "moves": [
      "Drug pricing rules and import taxes in the United States, its largest market outside India",
      "Inspections and warnings from drug regulators",
      "Questions about governance and dealings with companies linked to its founders",
      "Sales of its speciality medicines"
    ],
    "desk": "Equity Desk B",
    "moneyLabel": "How it makes money"
  },
  "5": {
    "what": "India's largest engineering and construction company, based in Mumbai. It builds what governments and large companies order, in India and abroad.",
    "money": [
      "Infrastructure: roads, bridges, metro rail, airports, water and power lines",
      "Energy projects: oil and gas plants on land and offshore, many in the Middle East",
      "Heavy engineering and defence equipment",
      "Listed subsidiaries in software services and in lending"
    ],
    "moves": [
      "Government spending on infrastructure, set in the annual budget",
      "Political stability and the pace of reforms",
      "Oil-rich countries in the Middle East spending on new projects",
      "Interest rates and the global investment cycle",
      "Size of new orders and margins on its projects"
    ],
    "desk": "Equity Desk B",
    "moneyLabel": "How it makes money"
  },
  "6": {
    "what": "A Mumbai-based maker of sport utility vehicles and the world's largest tractor maker by volume.",
    "money": [
      "Sport utility vehicles and pick-up trucks",
      "Tractors and farm machinery, sold mostly to farmers in villages",
      "Small commercial vehicles and a growing range of electric vehicles",
      "Stakes in group companies such as a vehicle finance lender"
    ],
    "moves": [
      "Vehicle sales data released every month",
      "Village incomes, crops and the monsoon",
      "Tax rates on vehicles and tractors",
      "Interest rates on vehicle loans",
      "Government policy on electric vehicles and imported cars",
      "Investments outside its main business"
    ],
    "desk": "Equity Desk B",
    "moneyLabel": "How it makes money"
  },
  "7": {
    "what": "₹ per 10 grams. 1 lot is 1 gram.",
    "money": [
      "Bought by investors as a safe place in times of fear",
      "Bought by central banks for their reserves",
      "Jewellery demand, especially in India and China"
    ],
    "moves": [
      "Interest rates in the United States: lower rates make gold more attractive",
      "The dollar: a weaker dollar usually lifts gold",
      "War, trade fights and financial stress",
      "India's import duty and the rupee"
    ],
    "desk": "Commodity Desk",
    "moneyLabel": "What it is used for"
  },
  "8": {
    "what": "₹ per kilogram. 1 lot is 100 grams.",
    "money": [
      "A precious metal that follows gold",
      "An industrial metal used in solar panels, electronics and batteries"
    ],
    "moves": [
      "The same forces as gold, but with bigger swings",
      "Factory activity and solar installations",
      "Buying waves by small investors"
    ],
    "desk": "Commodity Desk",
    "moneyLabel": "What it is used for"
  },
  "9": {
    "what": "₹ per barrel. 1 lot is 1 barrel.",
    "money": [
      "The main fuel for transport and a raw material for plastics and chemicals"
    ],
    "moves": [
      "Supply decisions by the group of major oil-exporting countries",
      "Wars and attacks near oil fields or shipping lanes in the Middle East",
      "World economic growth",
      "The rupee, since India imports most of its oil"
    ],
    "desk": "Commodity Desk",
    "moneyLabel": "What it is used for"
  },
  "10": {
    "what": "₹ per kilogram. 1 lot is 10 kilograms.",
    "money": [
      "Wiring, power grids, buildings, electric vehicles and electronics"
    ],
    "moves": [
      "Demand from China, the largest buyer",
      "Trade fights and import taxes",
      "Accidents and strikes at large mines",
      "World factory activity"
    ],
    "desk": "Commodity Desk",
    "moneyLabel": "What it is used for"
  }
};
