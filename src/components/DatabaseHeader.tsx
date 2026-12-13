import { primaryButtonClass, secondaryButtonClass } from "./styles";

interface DatabaseHeaderProps {
  onRemote: () => void;
  dbPath: string | null;
  loading: boolean;
  onOpen: () => Promise<void>;
  onClose: () => Promise<void>;
}

export function DatabaseHeader({
  dbPath,
  loading,
  onOpen,
  onClose,
  onRemote,
}: DatabaseHeaderProps) {
  return (
    <header className="flex flex-wrap items-center gap-3 border-b border-[#3a3f4b] bg-[#252830] px-4 py-3">
      <h1 className="text-[1.1rem] font-semibold">SQLite Desktop</h1>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onRemote}
          disabled={loading}
          className={secondaryButtonClass}
        >
          SSH 원격 DB
        </button>
        <button
          type="button"
          onClick={onOpen}
          disabled={loading}
          className={primaryButtonClass}
        >
          DB 열기
        </button>
        {dbPath && (
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className={secondaryButtonClass}
          >
            닫기
          </button>
        )}
      </div>
      {dbPath && (
        <p
          className="min-w-0 flex-1 truncate text-[0.85rem] text-[#9aa0a6]"
          title={dbPath}
        >
          {dbPath}
        </p>
      )}
    </header>
  );
}
