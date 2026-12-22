import Link from "next/link";
import { Logo } from "./logo";

const LINKS = [
  { href: "/", name: "Main" },
  { href: "/guru", name: "Unggah Soal" },
  { href: "/peringkat", name: "Peringkat" },
];

export function SiteHeader({ current }: { current: string }) {
  return (
    <header className="bg-sea text-white shadow-[inset_0_-6px_0_var(--color-sea-deep)]">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-2 px-5 pt-3 pb-5">
        <Link href="/" className="rounded-lg focus-visible:outline-white">
          <Logo className="h-9" />
        </Link>
        <nav className="flex flex-wrap gap-x-5 font-display text-lg">
          {LINKS.map(({ href, name }) => (
            <Link
              key={href}
              href={href}
              aria-current={href === current ? "page" : undefined}
              className="py-1.5 underline-offset-4 hover:underline focus-visible:outline-white aria-[current=page]:underline aria-[current=page]:decoration-sun aria-[current=page]:decoration-3"
            >
              {name}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
