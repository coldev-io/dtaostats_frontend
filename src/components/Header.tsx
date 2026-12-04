import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  { href: "#highlights", label: "Highlights" },
  { href: "#subnets", label: "Subnets" },
  { href: "#columns", label: "Columns" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/90 backdrop-blur">
      <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-1 py-2.5 md:h-[60px] md:flex-nowrap md:py-0">
        <a href="#main" aria-label="dTAO Stats home" className="brand flex items-center gap-2.5 text-[17px] font-semibold tracking-tight text-ink no-underline">
          <span aria-hidden="true" className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-accent font-mono font-semibold text-accent-ink">τ</span>
          <span>
            dTAO<b className="font-bold text-accent">Stats</b>
          </span>
        </a>
        <nav aria-label="Sections" className="order-3 -mx-3 flex w-full gap-1 md:order-none md:mx-0 md:w-auto">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted no-underline hover:bg-panel2 hover:text-ink md:py-2 md:text-[15px]">
              {l.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
