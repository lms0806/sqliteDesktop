import { useCallback, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { toast } from "sonner";
import * as database from "../api/database";
import type { ColumnInfo, QueryResult } from "../types";

const initialSql = "SELECT 1;";

export function useDatabaseSession() {
  const [dbPath, setDbPath] = useState<string | null>(null);
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<ColumnInfo[]>([]);
  const [sql, setSql] = useState(initialSql);
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const resetWorkspace = useCallback(() => {
    setSelectedTable(null);
    setColumns([]);
    setSql(initialSql);
    setResult(null);
  }, []);

  const openDatabase = useCallback(async () => {
    setError(null);
    try {
      const selected = await open({
        multiple: false,
        filters: [{ name: "SQLite", extensions: ["db", "sqlite", "sqlite3"] }],
      });
      if (!selected || typeof selected !== "string") return;

      setLoading(true);
      const info = await database.openDatabase(selected);
      setDbPath(info.path);
      setTables(info.tables);
      resetWorkspace();
      toast.success("데이터베이스를 열었습니다.", {
        description: `${info.tables.length}개 테이블을 찾았습니다.`,
      });
    } catch (e) {
      const message = String(e);
      setError(message);
      toast.error("데이터베이스를 열지 못했습니다.", { description: message });
    } finally {
      setLoading(false);
    }
  }, [resetWorkspace]);

  const selectTable = useCallback(async (table: string) => {
    setError(null);
    setSelectedTable(table);
    setSql(`SELECT * FROM "${table.replace(/"/g, '""')}" LIMIT 100;`);
    setLoading(true);
    try {
      const info = await database.getTableInfo(table);
      setColumns(info);
      setResult(null);
    } catch (e) {
      setError(String(e));
      setColumns([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const runQuery = useCallback(async () => {
    if (!dbPath) {
      setError("먼저 데이터베이스 파일을 여세요.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const data = await database.executeQuery(sql);
      setResult(data);
      toast.success("쿼리를 실행했습니다.", {
        description: `${data.rows.length}행을 반환했습니다.`,
      });
    } catch (e) {
      const message = String(e);
      setResult(null);
      setError(message);
      toast.error("쿼리 실행에 실패했습니다.", { description: message });
    } finally {
      setLoading(false);
    }
  }, [dbPath, sql]);

  const closeDatabase = useCallback(async () => {
    setError(null);
    try {
      await database.closeDatabase();
    } catch (e) {
      const message = String(e);
      setError(message);
      toast.error("데이터베이스를 닫지 못했습니다.", { description: message });
      return;
    }
    setDbPath(null);
    setTables([]);
    resetWorkspace();
    toast.success("데이터베이스를 닫았습니다.");
  }, [resetWorkspace]);

  return {
    dbPath,
    tables,
    selectedTable,
    columns,
    sql,
    setSql,
    result,
    error,
    loading,
    openDatabase,
    selectTable,
    runQuery,
    closeDatabase,
  };
}
