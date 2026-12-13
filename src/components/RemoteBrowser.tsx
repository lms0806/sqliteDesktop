import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { primaryButtonClass, secondaryButtonClass } from "./styles";

interface Profile {
  name: string;
  host: string;
  port: number;
  user: string;
  key: string;
}
interface Entry {
  path: string;
  directory: boolean;
}
const empty: Profile = { name: "", host: "", port: 22, user: "", key: "" };
function loadProfiles(): Profile[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem("ssh-profiles") ?? "[]",
    );
    if (!Array.isArray(value)) return [];
    return value.filter(
      (p: unknown): p is Profile =>
        typeof p === "object" &&
        p !== null &&
        "name" in p &&
        typeof p.name === "string" &&
        "host" in p &&
        typeof p.host === "string" &&
        "port" in p &&
        typeof p.port === "number" &&
        "user" in p &&
        typeof p.user === "string" &&
        "key" in p &&
        typeof p.key === "string",
    );
  } catch {
    return [];
  }
}
export function RemoteBrowser({
  onOpen,
  onClose,
  onConnect,
}: {
  onOpen: (path: string) => Promise<void>;
  onClose: () => void;
  onConnect: () => Promise<void>;
}) {
  const [profiles, setProfiles] = useState(loadProfiles);
  const [profile, setProfile] = useState(empty);
  const [path, setPath] = useState("/");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function browse(directory: string) {
    const result = await invoke<Entry[]>("remote_list", { path: directory });
    setEntries(
      result.sort(
        (a, b) =>
          Number(b.directory) - Number(a.directory) ||
          a.path.localeCompare(b.path),
      ),
    );
    setPath(directory);
  }
  async function act(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="SSH 원격 DB"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-6"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-lg bg-[#252830] p-5 text-[#e8eaed]">
        <div className="mb-4 flex justify-between">
          <h2>SSH 원격 DB</h2>
          <button type="button" disabled={busy} onClick={onClose}>
            닫기
          </button>
        </div>
        {!connected ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                await onConnect();
                await invoke("remote_connect", { profile });
                setConnected(true);
                await browse("/");
              });
            }}
          >
            <label>
              저장된 세션
              <select
                className="mb-3 block w-full bg-[#1a1d23] p-2"
                value=""
                onChange={(e) => {
                  const selected = profiles.find(
                    (p) => p.name === e.target.value,
                  );
                  if (selected) setProfile(selected);
                }}
              >
                <option value="">세션 선택</option>
                {profiles.map((p) => (
                  <option key={p.name}>{p.name}</option>
                ))}
              </select>
            </label>
            {(["name", "host", "user"] as const).map((field) => (
              <label key={field} className="mb-3 block">
                {
                  { name: "세션 이름", host: "서버 주소", user: "사용자" }[
                    field
                  ]
                }
                <input
                  required
                  className="block w-full bg-[#1a1d23] p-2"
                  value={profile[field]}
                  onChange={(e) => {
                    setProfile({ ...profile, [field]: e.target.value });
                  }}
                />
              </label>
            ))}
            <div className="mb-3">
              <label htmlFor="ssh-private-key">
                로컬 개인 키 경로 (비우면 SSH agent)
              </label>
              <div className="flex gap-2">
                <input
                  id="ssh-private-key"
                  disabled={busy}
                  className="min-w-0 flex-1 bg-[#1a1d23] p-2"
                  value={profile.key}
                  onChange={(e) => {
                    setProfile({ ...profile, key: e.target.value });
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  className={secondaryButtonClass}
                  onClick={() => {
                    void act(async () => {
                      const selected = await open({
                        title: "SSH 개인 키 선택",
                        multiple: false,
                        directory: false,
                      });
                      if (typeof selected === "string")
                        setProfile((current) => ({
                          ...current,
                          key: selected,
                        }));
                    });
                  }}
                >
                  파일 선택
                </button>
              </div>
            </div>
            <label>
              포트
              <input
                required
                type="number"
                min="1"
                max="65535"
                className="mb-3 block w-full bg-[#1a1d23] p-2"
                value={profile.port}
                onChange={(e) => {
                  setProfile({ ...profile, port: Number(e.target.value) });
                }}
              />
            </label>
            <p className="mb-3 text-xs text-[#9aa0a6]">
              먼저 OpenSSH로 서버 호스트 키를 확인하고 known_hosts에 등록하세요.
              Linux 서버의 sqlite3(JSON 지원), timeout, SFTP가 필요합니다.
              암호화된 키는 SSH agent를 사용하세요.
            </p>
            <button disabled={busy} className={primaryButtonClass}>
              연결
            </button>{" "}
            <button
              type="button"
              disabled={busy || !profile.name}
              className={secondaryButtonClass}
              onClick={() => {
                const next = [
                  ...profiles.filter((p) => p.name !== profile.name),
                  profile,
                ];
                localStorage.setItem("ssh-profiles", JSON.stringify(next));
                setProfiles(next);
              }}
            >
              세션 저장
            </button>{" "}
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                const next = profiles.filter((p) => p.name !== profile.name);
                localStorage.setItem("ssh-profiles", JSON.stringify(next));
                setProfiles(next);
              }}
            >
              세션 삭제
            </button>
          </form>
        ) : (
          <>
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void act(() => browse(path));
              }}
            >
              <input
                aria-label="원격 경로"
                className="min-w-0 flex-1 bg-[#1a1d23] p-2"
                value={path}
                onChange={(e) => {
                  setPath(e.target.value);
                }}
              />
              <button disabled={busy} className={secondaryButtonClass}>
                이동
              </button>
            </form>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                void act(() => browse(path.replace(/\/[^/]+\/?$/, "") || "/"));
              }}
            >
              상위 폴더
            </button>
            <ul className="my-3 max-h-72 overflow-auto">
              {entries.map((entry) => (
                <li key={entry.path}>
                  <button
                    type="button"
                    disabled={busy}
                    className="w-full p-2 text-left hover:bg-[#3a3f4b]"
                    onClick={() => {
                      void act(async () => {
                        if (entry.directory) await browse(entry.path);
                        else {
                          await onOpen(entry.path);
                          onClose();
                        }
                      });
                    }}
                  >
                    {entry.directory ? "📁" : "📄"}{" "}
                    {entry.path.split("/").pop()}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              disabled={busy}
              className={secondaryButtonClass}
              onClick={() => {
                void act(async () => {
                  await invoke("remote_disconnect");
                  setConnected(false);
                });
              }}
            >
              SSH 연결 해제
            </button>
          </>
        )}
        {busy && <p role="status">처리 중…</p>}
        {error && (
          <p role="alert" className="mt-3 text-red-300">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
