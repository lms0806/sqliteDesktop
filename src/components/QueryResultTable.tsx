import type { QueryResult } from "../types";
import {
  sectionTitleClass,
  tableClass,
  tableHeaderCellClass,
  tableCellClass,
} from "./styles";

export function QueryResultTable({ result }: { result: QueryResult }) {
  return (
    <section>
      <h2 className={sectionTitleClass}>
        결과{" "}
        <span className="text-[0.85rem] font-normal text-[#9aa0a6]">
          ({result.rows.length}행)
        </span>
      </h2>
      <div className="max-h-[360px] overflow-auto rounded-md border border-[#3a3f4b]">
        <table className={tableClass}>
          <thead>
            <tr>
              {result.columns.map((col) => (
                <th key={col} className={tableHeaderCellClass}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {result.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td
                    key={j}
                    className={`${tableCellClass} max-w-[280px] truncate whitespace-nowrap`}
                  >
                    {formatCell(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function formatCell(value: QueryResult["rows"][number][number]): string {
  if (value === null) return "NULL";
  return String(value);
}
