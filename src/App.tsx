import { DatabaseHeader } from "./components/DatabaseHeader";
import { useState } from "react";
import { RemoteBrowser } from "./components/RemoteBrowser";
import { DatabaseSidebar } from "./components/DatabaseSidebar";
import { QueryResultTable } from "./components/QueryResultTable";
import { QueryWorkspace } from "./components/QueryWorkspace";
import { SchemaTable } from "./components/SchemaTable";
import { useDatabaseSession } from "./hooks/useDatabaseSession";

function App() {
  const session = useDatabaseSession();
  const [showRemote, setShowRemote] = useState(false);

  return (
    <div className="flex h-screen flex-col bg-[#1a1d23] font-['Segoe_UI',system-ui,sans-serif] text-sm leading-normal text-[#e8eaed]">
      <DatabaseHeader
        onRemote={() => {
          setShowRemote(true);
        }}
        dbPath={session.dbPath}
        loading={session.loading}
        onOpen={session.openDatabase}
        onClose={session.closeDatabase}
      />
      {showRemote && (
        <RemoteBrowser
          onConnect={session.closeDatabase}
          onOpen={session.openRemoteDatabase}
          onClose={() => {
            setShowRemote(false);
          }}
        />
      )}
      {session.error && (
        <div className="border-b border-[#7a3a3a] bg-[#5c2a2a] px-4 py-2.5 text-[#ffb4b4]">
          {session.error}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <DatabaseSidebar
          dbPath={session.dbPath}
          tables={session.tables}
          selectedTable={session.selectedTable}
          loading={session.loading}
          onSelect={session.selectTable}
        />
        <main className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
          {session.selectedTable && session.columns.length > 0 && (
            <SchemaTable
              table={session.selectedTable}
              columns={session.columns}
            />
          )}
          <QueryWorkspace
            sql={session.sql}
            onChange={session.setSql}
            onRun={session.runQuery}
            disabled={session.loading || !session.dbPath}
            tables={session.tables}
            selectedTable={session.selectedTable}
            columns={session.columns}
          />
          {session.result && <QueryResultTable result={session.result} />}
        </main>
      </div>
    </div>
  );
}

export default App;
