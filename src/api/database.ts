import { invoke } from "@tauri-apps/api/core";
import type { ColumnInfo, DatabaseInfo, QueryResult } from "../types";

export function openDatabase(path: string): Promise<DatabaseInfo> {
  return invoke<DatabaseInfo>("open_database", { path });
}

export function getTableInfo(table: string): Promise<ColumnInfo[]> {
  return invoke<ColumnInfo[]>("get_table_info", { table });
}

export function executeQuery(sql: string): Promise<QueryResult> {
  return invoke<QueryResult>("execute_query", { sql });
}

export async function closeDatabase(): Promise<void> {
  await invoke("close_database");
}
