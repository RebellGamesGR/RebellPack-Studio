import { useEffect, useMemo, useState } from "react";
import {
  api,
  fmtBytes,
  fmtNumber,
  type DupReport,
  type RefReport,
  type RenameReport,
  type ReplaceReport,
  type TextureEntry,
  type UnusedReport,
} from "../api";
import { Icon } from "../components/Icon";
import { useStudio } from "../store";

type Tab = "refs" | "unused" | "dups" | "replace" | "rename";

const TABS: { id: Tab; label: string }[] = [
  { id: "refs", label: "References" },
  { id: "unused", label: "Unused" },
  { id: "dups", label: "Duplicates" },
  { id: "replace", label: "Find & replace" },
  { id: "rename", label: "Rename texture" },
];

export default function Hygiene() {
  const { packDir, selectPack, run, confirm, addLog, setStatus, showToast, busy, refreshSummary } = useStudio();
  const [tab, setTab] = useState<Tab>("refs");
  const [refs, setRefs] = useState<RefReport | null>(null);
  const [unused, setUnused] = useState<UnusedReport | null>(null);
  const [dups, setDups] = useState<DupReport | null>(null);

  // find & replace
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [extFilter, setExtFilter] = useState("all");
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [replaceReport, setReplaceReport] = useState<ReplaceReport | null>(null);

  // rename texture
  const [textures, setTextures] = useState<TextureEntry[]>([]);
  const [oldRel, setOldRel] = useState("");
  const [newName, setNewName] = useState("");
  const [renameReport, setRenameReport] = useState<RenameReport | null>(null);

  useEffect(() => {
    setRefs(null);
    setUnused(null);
    setDups(null);
    setReplaceReport(null);
    setRenameReport(null);
    if (!packDir) {
      setTextures([]);
      return;
    }
    api
      .listTextures(packDir)
      .then((list) => setTextures(list))
      .catch(() => setTextures([]));
  }, [packDir]);

  const runRefs = async () => {
    if (!packDir) return;
    const r = await run("Checking references…", async () => api.checkReferences(packDir));
    if (r) {
      setRefs(r);
      addLog(`References: ${r.references} checked in ${r.files} JSON files, ${r.missing.length} missing`, r.missing.length ? "warn" : "ok");
      setStatus(r.missing.length ? `${r.missing.length} broken reference(s)` : "All references resolve");
    }
  };

  const runUnused = async () => {
    if (!packDir) return;
    const r = await run("Finding unused textures…", async () => api.findUnusedTextures(packDir));
    if (r) {
      setUnused(r);
      addLog(`Unused textures: ${r.unused.length} of ${r.textureCount}`, r.unused.length ? "warn" : "ok");
      setStatus(`${r.unused.length} unused texture(s)`);
    }
  };

  const runDups = async () => {
    if (!packDir) return;
    const r = await run("Hashing textures…", async () => api.findDuplicateTextures(packDir));
    if (r) {
      setDups(r);
      addLog(`Duplicate textures: ${r.groups.length} group(s), ${fmtBytes(r.wastedBytes)} duplicated`, r.groups.length ? "warn" : "ok");
      setStatus(`${r.groups.length} duplicate group(s)`);
    }
  };

  const runReplace = async (dryRun: boolean) => {
    if (!packDir) return;
    if (!find) {
      showToast("Enter the text to find first", "info");
      return;
    }
    if (!dryRun) {
      const ok = await confirm({
        title: "Apply find & replace",
        message: `A backup ZIP of the pack is created first.\n\nFind: ${find}\nReplace with: ${replacement || "(nothing)"}\nFiles: ${extFilter}\n\nContinue?`,
        confirmLabel: "Backup & replace",
        danger: true,
      });
      if (!ok) return;
    }
    const r = await run(dryRun ? "Scanning for matches…" : "Replacing text…", async () =>
      api.replaceText(packDir, find, replacement, extFilter, caseSensitive, dryRun),
    );
    if (r) {
      setReplaceReport(r);
      if (r.applied) {
        addLog(`Replaced ${r.occurrences} occurrence(s) in ${r.filesChanged} file(s). Backup: ${r.backup}`, "ok");
        showToast(`Replaced ${r.occurrences} occurrence(s)`, "ok");
        setStatus(`Replaced ${r.occurrences} occurrence(s) in ${r.filesChanged} file(s)`);
        await refreshSummary();
      } else {
        addLog(`Preview: ${r.occurrences} occurrence(s) in ${r.filesChanged} file(s)`, r.occurrences ? "info" : "ok");
        setStatus(r.occurrences ? `${r.occurrences} match(es) — not applied yet` : "No matches found");
      }
    }
  };

  const selectedTexture = useMemo(() => textures.find((t) => t.rel === oldRel), [textures, oldRel]);
  const newRel = useMemo(() => {
    const trimmed = newName.trim();
    if (!oldRel || !selectedTexture) return "";
    if (trimmed.includes("/")) return trimmed;
    const folder = oldRel.includes("/") ? oldRel.slice(0, oldRel.lastIndexOf("/") + 1) : "";
    const base = trimmed.toLowerCase().endsWith(".png") ? trimmed : `${trimmed}.png`;
    return folder + base;
  }, [oldRel, newName, selectedTexture]);

  const runRename = async (dryRun: boolean) => {
    if (!packDir || !selectedTexture || !newRel) return;
    if (newRel === oldRel) {
      showToast("Enter a different file name", "info");
      return;
    }
    if (!dryRun) {
      const ok = await confirm({
        title: "Rename texture",
        message: `A backup ZIP of the pack is created first.\n\nRename:\n${oldRel}\n→\n${newRel}\n\nEvery JSON reference to the old name is rewritten. Continue?`,
        confirmLabel: "Rename & update",
        danger: true,
      });
      if (!ok) return;
    }
    const r = await run(dryRun ? "Scanning references…" : "Renaming texture…", async () =>
      api.renameTexture(packDir, oldRel, newRel, dryRun),
    );
    if (r) {
      setRenameReport(r);
      if (r.applied) {
        addLog(`Renamed ${r.oldRel} → ${r.newRel}, ${r.referencesUpdated} reference(s) updated`, "ok");
        showToast("Texture renamed", "ok");
        setStatus(`Renamed to ${r.newRel}`);
        setOldRel(r.newRel);
        setNewName("");
        const fresh = await api.listTextures(packDir).catch(() => null);
        if (fresh) setTextures(fresh);
        await refreshSummary();
      } else {
        addLog(`Rename preview: ${r.referencesUpdated} reference(s) in ${r.filesChanged} file(s)`, "info");
        setStatus(`${r.referencesUpdated} reference(s) will be updated`);
      }
    }
  };

  if (!packDir) {
    return (
      <div className="page">
        <div className="card hero-empty">
          <div className="hero-glyph">
            <Icon name="sparkles" size={40} />
          </div>
          <h2>Pack hygiene</h2>
          <p>Select a resource pack to check references, unused textures, duplicates and to refactor names safely.</p>
          <button className="btn btn-primary btn-lg" onClick={() => void selectPack()}>
            <Icon name="folder" size={18} /> Select pack folder
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={`tab ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "refs" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Texture & model references</h3>
              <p className="muted">
                Every texture, model and variable reference in the pack's JSON is checked against the pack itself and the
                vanilla 26.4 asset manifest. Anything unresolved here would show as a missing texture in game.
              </p>
            </div>
            <div className="head-actions">
              <button className="btn btn-primary btn-sm" onClick={() => void runRefs()} disabled={busy}>
                <Icon name="shield" size={14} /> Check references
              </button>
            </div>
          </div>
          {refs && (
            <>
              <div className="mini-stats">
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(refs.files)}</span>
                  <span className="mini-stat-label">JSON files</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(refs.references)}</span>
                  <span className="mini-stat-label">References</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(refs.missing.length)}</span>
                  <span className="mini-stat-label">Missing</span>
                </div>
              </div>
              {refs.missing.length === 0 ? (
                <div className="banner-ok">
                  <Icon name="check" size={15} /> Every reference resolves — to a file in the pack or to a vanilla asset.
                </div>
              ) : (
                <div className="hygiene-list">
                  {refs.missing.slice(0, 400).map((m, i) => (
                    <div className="hygiene-row" key={`${m.file}-${m.reference}-${i}`}>
                      <span className="badge badge-warn">{m.kind}</span>
                      <span className="mono hygiene-ref">{m.reference}</span>
                      <span className="muted small ellipsis">{m.expected}</span>
                      <span className="muted small ellipsis hygiene-file">{m.file}</span>
                    </div>
                  ))}
                  {refs.missing.length > 400 && <div className="muted small">…and {refs.missing.length - 400} more</div>}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "unused" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Unused textures</h3>
              <p className="muted">
                Pack textures that do not override a vanilla file and are not referenced by any model, blockstate or
                properties file. Optifine folders are ignored.
              </p>
            </div>
            <div className="head-actions">
              <button className="btn btn-primary btn-sm" onClick={() => void runUnused()} disabled={busy}>
                <Icon name="search" size={14} /> Scan for unused textures
              </button>
            </div>
          </div>
          {unused && (
            <>
              <div className="mini-stats">
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(unused.textureCount)}</span>
                  <span className="mini-stat-label">Textures</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(unused.unused.length)}</span>
                  <span className="mini-stat-label">Unused</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtBytes(unused.unused.reduce((a, u) => a + u.size, 0))}</span>
                  <span className="mini-stat-label">Size</span>
                </div>
              </div>
              {unused.unused.length === 0 ? (
                <div className="banner-ok">
                  <Icon name="check" size={15} /> No unused textures found.
                </div>
              ) : (
                <div className="hygiene-list">
                  {unused.unused.map((u) => (
                    <div className="hygiene-row" key={u.rel}>
                      <span className="mono hygiene-ref">{u.rel}</span>
                      <span className="muted small">{fmtBytes(u.size)}</span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "dups" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Duplicate textures</h3>
              <p className="muted">PNG files of the pack that are byte-for-byte identical.</p>
            </div>
            <div className="head-actions">
              <button className="btn btn-primary btn-sm" onClick={() => void runDups()} disabled={busy}>
                <Icon name="search" size={14} /> Find duplicates
              </button>
            </div>
          </div>
          {dups && (
            <>
              <div className="mini-stats">
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(dups.textureCount)}</span>
                  <span className="mini-stat-label">PNGs hashed</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtNumber(dups.groups.length)}</span>
                  <span className="mini-stat-label">Groups</span>
                </div>
                <div className="mini-stat">
                  <span className="mini-stat-value">{fmtBytes(dups.wastedBytes)}</span>
                  <span className="mini-stat-label">Wasted</span>
                </div>
              </div>
              {dups.groups.length === 0 ? (
                <div className="banner-ok">
                  <Icon name="check" size={15} /> No duplicate textures.
                </div>
              ) : (
                <div className="hygiene-list">
                  {dups.groups.map((g, i) => (
                    <div className="dup-group" key={i}>
                      <div className="dup-head">
                        <span className="badge badge-warn">{g.files.length} identical</span>
                        <span className="muted small">{fmtBytes(g.size)} each</span>
                      </div>
                      {g.files.map((f) => (
                        <div className="mono small hygiene-file" key={f}>
                          {f}
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === "replace" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Find & replace in text files</h3>
              <p className="muted">
                Rewrite a string across the pack's JSON, .mcmeta, .properties or .txt files. Preview first; applying
                creates a backup ZIP.
              </p>
            </div>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Find</span>
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="e.g. blocks/planks_oak" spellCheck={false} />
            </label>
            <label className="field">
              <span className="field-label">Replace with</span>
              <input value={replacement} onChange={(e) => setReplacement(e.target.value)} placeholder="e.g. block/oak_planks" spellCheck={false} />
            </label>
            <label className="field">
              <span className="field-label">Files</span>
              <select className="select-sm" value={extFilter} onChange={(e) => setExtFilter(e.target.value)}>
                <option value="all">All text files</option>
                <option value="json">JSON only</option>
                <option value="mcmeta">.mcmeta only</option>
                <option value="properties">.properties only</option>
                <option value="txt">.txt only</option>
              </select>
            </label>
            <label className="checkbox field-inline">
              <input type="checkbox" checked={caseSensitive} onChange={(e) => setCaseSensitive(e.target.checked)} />
              <span>Case sensitive</span>
            </label>
          </div>
          <div className="toolbar-row">
            <button className="btn btn-ghost btn-sm" onClick={() => void runReplace(true)} disabled={busy || !find}>
              <Icon name="search" size={14} /> Preview matches
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => void runReplace(false)}
              disabled={busy || !find || !replaceReport || replaceReport.occurrences === 0}
            >
              <Icon name="save" size={14} /> Apply with backup
            </button>
          </div>
          {replaceReport && (
            <>
              <div className="banner-ok">
                <Icon name={replaceReport.occurrences ? "info" : "check"} size={15} />
                {replaceReport.occurrences} occurrence(s) in {replaceReport.filesChanged} file(s)
                {replaceReport.applied ? " — applied." : " — preview only."}
                {replaceReport.truncated ? " (list truncated)" : ""}
              </div>
              <div className="hygiene-list">
                {replaceReport.hits.map((h, i) => (
                  <div className="replace-hit" key={i}>
                    <div className="muted small mono">
                      {h.file}:{h.line}
                    </div>
                    <div className="diff-before mono small">− {h.before}</div>
                    <div className="diff-after mono small">+ {h.after}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "rename" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Rename a texture and update every reference</h3>
              <p className="muted">
                The PNG (and its .mcmeta) is renamed and every model / blockstate reference across the pack is rewritten
                to the new name. Preview first; applying creates a backup ZIP.
              </p>
            </div>
          </div>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Texture to rename</span>
              <select className="select-sm" value={oldRel} onChange={(e) => setOldRel(e.target.value)}>
                <option value="">Choose a texture…</option>
                {textures.map((t) => (
                  <option key={t.rel} value={t.rel}>
                    {t.rel}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">New file name (same folder unless a path is typed)</span>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. oak_planks_custom.png" spellCheck={false} />
            </label>
          </div>
          {newRel && (
            <div className="muted small mono">
              → {newRel}
            </div>
          )}
          <div className="toolbar-row">
            <button className="btn btn-ghost btn-sm" onClick={() => void runRename(true)} disabled={busy || !oldRel || !newRel}>
              <Icon name="search" size={14} /> Preview references
            </button>
            <button
              className="btn btn-primary btn-sm"
              onClick={() => void runRename(false)}
              disabled={busy || !oldRel || !newRel || !renameReport || newRel === oldRel}
            >
              <Icon name="save" size={14} /> Rename & update
            </button>
          </div>
          {renameReport && (
            <>
              <div className="banner-ok">
                <Icon name="info" size={15} />
                {renameReport.referencesUpdated} reference(s) in {renameReport.filesChanged} file(s)
                {renameReport.applied ? " — renamed." : " — preview only."}
              </div>
              <div className="hygiene-list">
                {renameReport.moved.map((m, i) => (
                  <div className="mono small" key={i}>
                    {m}
                  </div>
                ))}
                {renameReport.hits.map((h, i) => (
                  <div className="replace-hit" key={i}>
                    <div className="muted small mono">
                      {h.file}:{h.line}
                    </div>
                    <div className="diff-before mono small">− {h.before}</div>
                    <div className="diff-after mono small">+ {h.after}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
