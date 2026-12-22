import type { KisiRow } from "@/lib/types";

/** The teacher's question grid: what each question measures and its cognitive level. */
export function KisiTable({ rows, title }: { rows: KisiRow[]; title: string }) {
  return (
    <>
      <p className="text-ink-soft">{title}</p>
      <table className="mt-2 w-full border-collapse leading-snug">
        <thead>
          <tr className="border-b-2 border-line text-left align-bottom text-sm leading-tight text-ink-soft [&>th]:py-2 [&>th]:font-bold">
            <th scope="col">Indikator Soal</th>
            <th scope="col" className="w-13 text-center">
              Nomor Soal
            </th>
            <th scope="col" className="w-17 text-center">
              Level Kognitif
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ number, indicator, cognitive }) => (
            <tr key={number} className="border-b border-line last:border-0 [&>td]:py-2.5">
              <td className="pr-2">{indicator}</td>
              <td className="text-center font-display text-lg">{number}</td>
              <td className="text-center font-bold">{cognitive}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
