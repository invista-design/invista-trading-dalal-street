import Image from "next/image";
import Link from "next/link";

const entries = [
  { href: "/login", title: "Team sign in", text: "Your portfolio, the market, the news and every trade your team makes." },
  { href: "/staff", title: "Brokers and organisers", text: "Register trades from the signed slips, or run the competition." },
  { href: "/board", title: "Market board", text: "Live prices and trades for the big screen. No sign in needed." },
  { href: "/rules", title: "Rulebook", text: "Every rule of the Finals: how to trade, price limits, black swans and the final ranking." },
];

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-12">
      <div className="flex flex-col items-start gap-8 md:flex-row md:items-center">
        <Image src="/invista-logo.png" alt="InVista, The Investment Club of IMI Delhi" width={150} height={150} priority />
        <div>
          <p className="text-muted">InVista, The Investment Club of IMI Delhi, presents</p>
          <h1 className="font-display mt-2 text-5xl leading-tight text-gold-soft md:text-6xl">Market Mayhem</h1>
          <p className="font-display text-3xl text-ink md:text-4xl">Dalal Street Challenge</p>
        </div>
      </div>
      <p className="mt-8 max-w-2xl text-lg leading-relaxed text-muted">
        15 teams trade 6 stocks and 4 commodities with one another over 3 phases. Deals are agreed face to face, signed on a slip
        and registered by the broker of each desk. The best portfolio at the final prices wins.
      </p>
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {entries.map((e) => (
          <Link key={e.href} href={e.href} className="group rounded-lg border border-rule bg-navy/70 p-5 transition-colors hover:border-gold">
            <div className="text-lg font-semibold group-hover:text-gold-soft">{e.title}</div>
            <p className="mt-2 text-sm leading-relaxed text-muted">{e.text}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
