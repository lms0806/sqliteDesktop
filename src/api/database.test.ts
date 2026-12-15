import { beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import {
  openDatabase,
  getTableInfo,
  executeQuery,
  closeDatabase,
} from "./database";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
beforeEach(() => {
  vi.resetAllMocks();
});

it("passes database paths unchanged to the backend", async () => {
  const info = { path: "folder/my database.db", tables: ["users"] };
  vi.mocked(invoke).mockResolvedValue(info);
  expect(await openDatabase(info.path)).toEqual(info);
  expect(invoke).toHaveBeenCalledWith("open_database", { path: info.path });
});

it("passes table identifiers as IPC data", async () => {
  vi.mocked(invoke).mockResolvedValue([]);
  expect(await getTableInfo('a"b')).toEqual([]);
  expect(invoke).toHaveBeenCalledWith("get_table_info", { table: 'a"b' });
});

it("preserves empty result column metadata", async () => {
  const result = { columns: ["id"], rows: [] };
  vi.mocked(invoke).mockResolvedValue(result);
  expect(await executeQuery("SELECT id FROM users WHERE 0")).toEqual(result);
  expect(invoke).toHaveBeenCalledWith("execute_query", {
    sql: "SELECT id FROM users WHERE 0",
  });
});

it("propagates backend query errors", async () => {
  vi.mocked(invoke).mockRejectedValue(new Error("read only"));
  await expect(executeQuery("DELETE FROM users")).rejects.toThrow("read only");
});

it("awaits database closure and propagates closure failures", async () => {
  vi.mocked(invoke).mockResolvedValue(undefined);
  await closeDatabase();
  expect(invoke).toHaveBeenCalledWith("close_database");
  vi.mocked(invoke).mockRejectedValue(new Error("busy"));
  await expect(closeDatabase()).rejects.toThrow("busy");
});
