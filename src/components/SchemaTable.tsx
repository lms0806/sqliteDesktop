import type { ColumnInfo } from "../types";
import {
  sectionTitleClass,
  tableClass,
  tableHeaderCellClass,
  tableCellClass,
} from "./styles";

interface SchemaTableProps {
  table: string;
  columns: ColumnInfo[];
}

export function SchemaTable({ table, columns }: SchemaTableProps) {
  return (
    <section>
      <h2 className={sectionTitleClass}>{table} 스키마</h2>
      <table className={tableClass}>
        <thead>
          <tr>
            <th className={tableHeaderCellClass}>컬럼</th>
            <th className={tableHeaderCellClass}>타입</th>
            <th className={tableHeaderCellClass}>NOT NULL</th>
            <th className={tableHeaderCellClass}>PK</th>
            <th className={tableHeaderCellClass}>기본값</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((col) => (
            <tr key={col.cid}>
              <td className={tableCellClass}>{col.name}</td>
              <td className={tableCellClass}>{col.type_name || "—"}</td>
              <td className={tableCellClass}>{col.notnull ? "Y" : ""}</td>
              <td className={tableCellClass}>{col.pk ? "Y" : ""}</td>
              <td className={tableCellClass}>{col.default_value ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
