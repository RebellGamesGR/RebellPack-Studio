import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText, fmtBytes, fmtNumber, joinPath, type InspectRow } from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

const PAGE = 400;

export default function Inspector() {
  const { packDir, selectPack, showToast } = useStudio();
  const [rows, setRows] = useState<InspectRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [limit, setLimit] = useState(PAGE);
  const loadedFor = useRef("");

  const scan = (dir: string) => {
    setLoading(true);
    setError(null);
    api
      .scanPack(dir)
      .then((list) => setRows(list))
      .catch((e) => setError(errText(e)))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (packDir && loadedFor.current !== packDir) {
      loadedFor.current = packDir;
      setRows([]);
      scan(packDir);
    }
    if (!packDir) {
      loadedFor.current = "";
      setRows([]);
    }
  }, [packDir]);

  const types = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => set.add(r.kind));
    return ["all", ...Array.from(set).sort()];
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter !== "all" && r.kind !== typeFilter) return false;
      if (!q) return true;
      return r.rel.toLowerCase().includes(q) || r.info.toLowerCase().includes(q);
    });
  }, [rows, query, typeFilter]);

  useEffect(() => setLimit(PAGE), [query, typeFilter]);

  const visible = filtered.slice(0, limit);

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="search" size={40} />
          </div>
          <h2>Pack inspector</h2>
          <p>Select a pack to search and inspect every asset — sizes, dimensions and metadata.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page page-fill">
      <div className="card inspector-toolbar">
        <div className="search-field grow">
          <Icon name="search" size={16} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search paths or info…" spellCheck={false} />
        </div>
        <select className="select-sm" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          {types.map((t) => (
            <option key={t} value={t}>
              {t === "all" ? "All types" : t}
            </option>
          ))}
        </select>
        <span className="muted small">
          {loading ? "Scanning pack…" : `${fmtNumber(filtered.length)} of ${fmtNumber(rows.length)} files`}
        </span>
        <button className="btn btn-ghost btn-sm" onClick={() => scan(packDir)} disabled={loading}>
          <Icon name="refresh" size={14} /> Rescan
        </button>
      </div>

      {error && (
        <div className="card error-card">
          <Icon name="alert" size={16} /> {error}
        </div>
      )}

      <div className="card table-card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Path</th>
                <th className="col-sm">Type</th>
                <th className="col-num">Size</th>
                <th className="col-sm">Dimensions</th>
                <th>Info</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.rel}
                  onDoubleClick={() => api.openFile(joinPath(packDir, r.rel)).catch((e) => showToast(errText(e), "error"))}
                  title="Double-click to open this file"
                >
                  <td className="mono cell-path">{r.rel}</td>
                  <td><span className="badge badge-muted">{r.kind}</span></td>
                  <td className="col-num">{fmtBytes(r.size)}</td>
                  <td className={r.dims === "broken" ? "error-text" : ""}>{r.dims || "—"}</td>
                  <td className={r.info === "INVALID JSON" ? "error-text" : "muted"}>{r.info || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && filtered.length === 0 && (
            <div className="empty-inline">
              <Icon name="search" size={18} />
              <span>No files match your search.</span>
            </div>
          )}
        </div>
        {filtered.length > limit && (
          <div className="load-more">
            <button className="btn btn-ghost" onClick={() => setLimit((l) => l + PAGE)}>
              Show {Math.min(PAGE, filtered.length - limit)} more
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
