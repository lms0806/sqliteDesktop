interface DatabaseSidebarProps {
  dbPath: string | null;
  tables: string[];
  selectedTable: string | null;
  loading: boolean;
  onSelect: (table: string) => Promise<void>;
}

export function DatabaseSidebar({
  dbPath,
  tables,
  selectedTable,
  loading,
  onSelect,
}: DatabaseSidebarProps) {
  return (
    <aside className="w-[220px] shrink-0 overflow-y-auto border-r border-[#3a3f4b] bg-[#22252c] p-3">
      <h2 className="mb-2.5 text-[0.85rem] font-semibold tracking-[0.05em] text-[#9aa0a6] uppercase">
        테이블
      </h2>
      {!dbPath && (
        <p className="text-[0.85rem] text-[#6b7280]">
          DB 파일을 열면 테이블 목록이 표시됩니다.
        </p>
      )}
      <ul className="m-0 list-none p-0">
        {tables.map((table) => (
          <li key={table} className="mb-1">
            <button
              type="button"
              className={`w-full cursor-pointer rounded-md px-2.5 py-2 text-left text-[#c8ccd2] enabled:hover:bg-[#2e323a] disabled:cursor-not-allowed disabled:opacity-50 ${
                selectedTable === table
                  ? "bg-[#353b47] text-white"
                  : "bg-transparent"
              }`}
              onClick={() => onSelect(table)}
              disabled={loading}
            >
              {table}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
