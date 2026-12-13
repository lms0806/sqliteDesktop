import { lazy, Suspense, useCallback, useState } from "react";
import type { ColumnInfo } from "../types";
import { primaryButtonClass } from "./styles";

const SqlEditor = lazy(() => import("../SqlEditor"));

interface QueryWorkspaceProps {
  sql: string;
  onChange: (value: string) => void;
  onRun: () => Promise<void>;
  disabled: boolean;
  tables: string[];
  selectedTable: string | null;
  columns: ColumnInfo[];
}

export function QueryWorkspace({
  sql,
  onChange,
  onRun,
  disabled,
  tables,
  selectedTable,
  columns,
}: QueryWorkspaceProps) {
  const [isEditorRequested, setIsEditorRequested] = useState(false);
  const requestRunQuery = useCallback(() => {
    void onRun();
  }, [onRun]);

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h2 className="text-[0.95rem]">SQL (SELECT)</h2>
          <p className="mt-1 text-xs text-[#9aa0a6]">
            <kbd className="rounded border border-[#3a3f4b] bg-[#22252c] px-1 py-0.5 font-mono text-[0.7rem] text-[#c8ccd2]">
              Ctrl+Enter
            </kbd>{" "}
            실행 · Ctrl+Space 자동완성
          </p>
        </div>
        <button
          type="button"
          onClick={onRun}
          disabled={disabled}
          className={primaryButtonClass}
        >
          실행
        </button>
      </div>
      {isEditorRequested ? (
        <Suspense
          fallback={
            <SqlEditorFallback value={sql} onChange={onChange} isLoading />
          }
        >
          <SqlEditor
            value={sql}
            onChange={onChange}
            onRun={requestRunQuery}
            tables={tables}
            selectedTable={selectedTable}
            columns={columns}
          />
        </Suspense>
      ) : (
        <SqlEditorFallback
          value={sql}
          onChange={onChange}
          onFocus={() => {
            setIsEditorRequested(true);
          }}
        />
      )}
    </section>
  );
}

interface SqlEditorFallbackProps {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
  isLoading?: boolean;
}

function SqlEditorFallback({
  value,
  onChange,
  onFocus,
  isLoading = false,
}: SqlEditorFallbackProps) {
  return (
    <textarea
      aria-busy={isLoading}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onFocus={onFocus}
      placeholder="SELECT * FROM table_name LIMIT 100;"
      className="min-h-[132px] w-full resize-y rounded-md border border-[#3a3f4b] bg-[#252830] px-3 py-2.5 font-['Cascadia_Code','Consolas',monospace] text-[0.9rem] text-[#e8eaed] outline-none"
    />
  );
}
