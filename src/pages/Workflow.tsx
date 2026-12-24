import { useEffect, useState } from "react";
import { api, baseName, errText, fmtNumber, pickFolder, type CustomTargetInfo, type MigrationTarget, type MigrateResult, type RefReport, type ValidateResult } from "../api";
import { Icon } from "../components/Icon";
import { LogPanel } from "../components/LogPanel";
import { Stepper, defaultSteps } from "../components/Stepper";
import { useStudio } from "../store";

export default function Workflow() {
  const {
    packDir,
    summary,
    validation,
    selectPack,
    setPackDir,
    runValidate,
    run,
    confirm,
    addLog,
    setStatus,
    showToast,
    refreshSummary,
    navigate,
    log,
    clearLog,
    busy,
    job,
    completeJob,
  } = useStudio();
  const [lastMigrate, setLastMigrate] = useState<MigrateResult | null>(null);
  const [health, setHealth] = useState<{ refs: RefReport; v: ValidateResult } | null>(null);
  const [targets, setTargets] = useState<MigrationTarget[]>([]);
  const [targetId, setTargetId] = useState("26.4");
  const [customTarget, setCustomTarget] = useState<{ dir: string; info: CustomTargetInfo } | null>(null);

  useEffect(() => {
    api
      .migrationTargets()
      .then((ts) => {
        setTargets(ts);
        if (ts.length && !ts.some((t) => t.id === targetId)) setTargetId(ts[0].id);
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const target = targets.find((t) => t.id === targetId) ?? null;
  const isCustom = targetId === "custom" && customTarget !== null;
  const targetIsCurrent = !isCustom && (!target || target.packFormat === null);
  const customFmtText = (info: CustomTargetInfo) =>
    info.packFormat === null ? `format range ${info.minFormat}–${info.maxFormat}` : `pack_format ${info.packFormat}`;

  const chooseCustomTarget = async () => {
    const dir = await pickFolder("Choose the custom pack whose layout you want to migrate into");
    if (!dir) return;
    try {
      const info = await api.inspectMigrationTarget(dir);
      setCustomTarget({ dir, info });
      setTargetId("custom");
    } catch (e) {
      setCustomTarget(null);
      showToast(errText(e), "error");
    }
  };

  const hasPack = Boolean(packDir) && Boolean(summary?.exists);
  const steps = defaultSteps({ hasPack, validatedClean: validation ? validation.errors === 0 : false, migrateDone: Boolean(lastMigrate) });

  const handleMigrate = async () => {
    // If the selected pack is an un-migrated 1.12 pack, migrate it directly (one click, no re-picking).
    let src: string | null = "";
    if (packDir && (await api.isLegacyPack(packDir).catch(() => false))) {
      src = packDir;
    } else {
      src = await pickFolder("Select the old resource pack to migrate");
    }
    if (!src) return;
    const outSuffix = isCustom && customTarget ? customTarget.info.suffix : target?.suffix ?? "26.4";
    const out = `${src.replace(/[\\/]+$/, "")}_${outSuffix}`;
    const targetNote = isCustom && customTarget
      ? `a merge into ${customTarget.info.label} (${customFmtText(customTarget.info)}) — the output starts as a full copy of that pack (all its files) with your pack's files layered on top: your textures/models replace the base pack's file where the path matches, everything else comes from the base pack`
      : targetIsCurrent
        ? "the modern 26.x layout"
        : `the ${target?.label ?? targetId} layout (pack_format ${target?.packFormat}) — renamed to ${targetId} paths, textures that do not fit that version are left out`;
    const ok = await confirm({
      title: "Migrate pack",
      message: `Migrate “${baseName(src)}” to ${targetNote}?\n\nOutput folder:\n${out}\n\nA ZIP and a migration report are written next to it.`,
      confirmLabel: "Start migration",
    });
    if (!ok) return;
    setHealth(null);
    const res = await run("Migrating pack…", async () => {
      addLog(`Migrating ${src} → ${out} (target: ${isCustom && customTarget ? customTarget.info.label : target?.label ?? targetId})`, "cmd");
      const r = await api.migratePack(src, out, isCustom ? null : targetIsCurrent ? null : targetId, isCustom && customTarget ? customTarget.dir : null);
      addLog(
        `source ${r.stats.source} · copied ${r.stats.copied}${r.stats.baseFiles ? ` · base files ${r.stats.baseFiles}` : ""} · mapped ${r.stats.mapped} · unmapped ${r.stats.unmapped} · skipped ${r.stats.skipped} · collisions ${r.stats.collisions}`,
      );
      addLog(`Output: ${r.outDir}`, "ok");
      addLog(`ZIP: ${r.zipPath}`, "ok");
      addLog(`Report: ${r.reportPath}`, "ok");
      setStatus(`Migration complete — ${r.stats.mapped} mapped, ${r.stats.unmapped} unresolved`);
      return r;
    });
    if (res) {
      setLastMigrate(res);
      setPackDir(res.outDir);
      showToast(`Migrated to ${baseName(res.outDir)}`, "ok");
      if (!targetIsCurrent) {
        // The post-migration health check validates against the 26.x manifest, so it only makes
        // sense for the current target. Older targets finish with the report + stats instead.
        setStatus(`Migration complete — ${res.stats.mapped} mapped, ${res.stats.unmapped} unresolved (target ${res.targetLabel})`);
        if (job === "migrate") {
          completeJob({
            title: "Migration complete",
            message: `“${baseName(src)}” was migrated into ${res.targetLabel} as “${baseName(res.outDir)}”. ${res.stats.mapped} file(s) mapped, ${res.stats.unmapped} left on legacy paths${res.stats.baseFiles ? `, ${res.stats.baseFiles} file(s) carried over from the base pack` : ""}${res.incompatible.length ? `, ${res.incompatible.length} texture(s) left out because the base texture has a different UV layout` : ""}. See the report for details.`,
            actions: [
              { label: "Open the output folder", run: () => void api.openPath(res.outDir).catch(() => undefined) },
              { label: "Validate the pack", run: () => navigate("validate") },
              { label: "Export & deploy", primary: true, run: () => navigate("deploy") },
            ],
          });
        }
        return;
      }
      // Health check straight after migrating: validation + broken texture/model references.
      const checks = await run("Checking the migrated pack…", async () => {
        const [v, refs] = await Promise.all([api.validatePack(res.outDir), api.checkReferences(res.outDir)]);
        const bad = v.errors > 0 || refs.missing.length > 0;
        addLog(
          `Health check: ${v.errors} validation error(s), ${v.warnings} warning(s) · ${refs.references} reference(s) in ${refs.files} JSON file(s), ${refs.missing.length} missing`,
          bad ? "warn" : "ok",
        );
        return { v, refs };
      });
      if (checks) {
        setHealth(checks);
        setStatus(
          checks.v.errors > 0 || checks.refs.missing.length > 0
            ? `Migration done — health check found ${checks.refs.missing.length} missing reference(s), ${checks.v.errors} error(s)`
            : "Migration done — health check clean",
        );
      }
      if (job === "migrate") {
        const clean = !checks || (checks.v.errors === 0 && checks.refs.missing.length === 0);
        completeJob({
          title: "Migration complete",
          message: `“${baseName(src)}” was migrated to “${baseName(res.outDir)}”. ${
            clean
              ? "The health check is clean — nothing missing."
              : `The health check found ${checks ? checks.refs.missing.length : 0} missing reference(s) and ${
                  checks ? checks.v.errors : 0
                } validation error(s) — open the list below to review.`
          }`,
          actions: [
            { label: "Validate the pack", run: () => navigate("validate") },
            { label: "Open the editors", run: () => navigate("textures") },
            { label: "Export & deploy", primary: true, run: () => navigate("deploy") },
          ],
        });
      }
    }
  };

  const handleAutoFix = async () => {
    if (!packDir) {
      showToast("Select a pack folder first", "error");
      return;
    }
    const ok = await confirm({
      title: "Auto-fix and validate",
      message:
        "A backup ZIP is created first.\n\nAuto-fix then removes mismatched panorama files, legacy models/ and blockstates/ folders, and obsolete unicode font pages.\n\nContinue?",
      confirmLabel: "Backup & repair",
      danger: true,
    });
    if (!ok) return;
    const res = await run("Repairing pack…", async () => {
      addLog(`Repairing ${packDir} …`, "cmd");
      const r = await api.repairPack(packDir);
      if (r.backupPath) addLog(`Backup saved: ${r.backupPath}`, "info");
      addLog(`Removed ${r.removed.length} item(s)`, r.removed.length ? "warn" : "info");
      for (const item of r.removed.slice(0, 100)) addLog(`  − ${item}`);
      if (r.removed.length > 100) addLog(`  … and ${r.removed.length - 100} more`);
      return r;
    });
    if (res) {
      showToast(res.removed.length ? `Removed ${res.removed.length} item(s)` : "Nothing needed repairing", "ok");
      setStatus("Repair finished — validating again");
      await refreshSummary();
      await runValidate();
    }
  };

  const handleExport = async () => {
    if (!packDir) {
      showToast("Select a pack folder first", "error");
      return;
    }
    addLog("Validating before export …", "cmd");
    const v = await runValidate();
    const ok = await confirm({
      title: "Export pack",
      message: v && v.errors > 0
        ? `Validation still reports ${v.errors} error(s).\n\nExport the pack anyway?`
        : `Create a clean installable ZIP from “${baseName(packDir)}”?`,
      confirmLabel: "Export ZIP",
      danger: Boolean(v && v.errors > 0),
    });
    if (!ok) return;
    const res = await run("Exporting pack…", async () => {
      const r = await api.exportPack(packDir);
      addLog(`Exported ${r.files} files → ${r.zipPath}`, "ok");
      setStatus(`Exported: ${r.zipPath}`);
      return r;
    });
    if (res) {
      showToast(`Exported ${fmtNumber(res.files)} files as a ZIP`, "ok");
      api.openPath(res.zipPath, true).catch(() => undefined);
    }
  };

  return (
    <div className="page">
      {job === "migrate" && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Migrate an older pack</h3>
              <p className="muted">
                {packDir
                  ? `Working on “${baseName(packDir)}”. Press Run Migration below — if it is an un-migrated 1.12 pack it is converted directly; the original is never changed.`
                  : "First select the old resource pack folder (the one with textures/blocks inside). The migration writes a new folder, a ZIP and a report next to it."}
              </p>
            </div>
          </div>
          {!packDir && (
            <div className="card-foot-actions">
              <button className="btn btn-primary" onClick={() => void selectPack()} disabled={busy}>
                <Icon name="folder" size={16} /> Select the old pack folder
              </button>
            </div>
          )}
        </div>
      )}
      <div className="card">
        <div className="card-head">
          <div>
            <h3>Guided workflow</h3>
            <p className="muted">Run the main pack operations in one window. Repair actions always create a backup first.</p>
          </div>
        </div>
        <div className="target-row">
          <span className="field-label">Target version</span>
          <div className="chip-row">
            {(targets.length ? targets : [{ id: "26.4", label: "Minecraft 26.4 (current)", suffix: "26.4", packFormat: null } as MigrationTarget]).map((t) => (
              <button
                key={t.id}
                className={`chip ${t.id === targetId ? "chip-ok" : ""}`}
                onClick={() => setTargetId(t.id)}
                title={t.packFormat === null ? "Current 26.x layout (min_format 97 – max_format 104)" : `Writes pack_format ${t.packFormat} and renames files to the ${t.label} layout`}
              >
                {t.label}
              </button>
            ))}
            <button
              className={`chip ${targetId === "custom" ? "chip-ok" : ""}`}
              onClick={() => void chooseCustomTarget()}
              disabled={busy}
              title="Pick another resource pack folder and migrate into its layout — its file list, pack format and entity texture sizes are read from that pack"
            >
              <Icon name="folder" size={13} /> {isCustom && customTarget ? customTarget.info.label : "Another pack folder…"}
            </button>
          </div>
          <p className="muted small">
            {isCustom && customTarget ? (
              <>
                Merge into {customTarget.info.label}: the output starts as a full copy of that pack (
                {fmtNumber(customTarget.info.assets)} asset files, {fmtNumber(customTarget.info.entityTextures)} entity
                textures; writes {customFmtText(customTarget.info)}). Your pack&apos;s textures and models are layered on
                top — where both have the same path yours replaces the base pack&apos;s file; everything your pack does not
                provide comes from the base pack. Click the chip to pick a different folder.
              </>
            ) : targetIsCurrent ? (
              "The current 26.x layout: rename maps, equipment textures, 26.x pack.mcmeta and a post-migration health check."
            ) : (
              `Older ${target?.label} layout: files are renamed to that version's paths, armour and other pre-26.x folders stay put, textures that do not fit its mob models are left out, and pack.mcmeta gets pack_format ${target?.packFormat}.`
            )}
          </p>
        </div>
        <Stepper steps={steps} onStep={() => undefined} compact />
      </div>

      <div className="card">
        <div className="workflow-actions">
          <button className="btn btn-primary" onClick={() => void handleMigrate()} disabled={busy}>
            <Icon name="workflow" size={16} /> Run Migration
          </button>
          <button className="btn btn-ghost" onClick={() => void runValidate()} disabled={busy || !packDir}>
            <Icon name="shield" size={16} /> Validate
          </button>
          <button className="btn btn-ghost" onClick={() => void handleAutoFix()} disabled={busy || !packDir}>
            <Icon name="hammer" size={16} /> Auto-Fix + Validate
          </button>
          <button className="btn btn-ghost" onClick={() => void handleExport()} disabled={busy || !packDir}>
            <Icon name="download" size={16} /> Export Pack
          </button>
          <span className="spacer" />
          <button className="btn btn-ghost" onClick={() => void selectPack()} disabled={busy}>
            <Icon name="folder" size={16} /> {packDir ? "Change pack" : "Select pack"}
          </button>
        </div>
        <div className="workflow-pack muted">
          {packDir ? (
            <>
              Working on <strong>{baseName(packDir)}</strong> — {packDir}
            </>
          ) : (
            "No pack selected yet — select a pack folder, or run a migration to create one."
          )}
        </div>
      </div>

      {lastMigrate && (
        <div className="card">
          <div className="card-head">
            <div>
              <h3>Last migration</h3>
              <p className="muted">
                {lastMigrate.outDir}
              </p>
            </div>
            <div className="head-actions">
              <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(lastMigrate.outDir).catch(() => undefined)}>
                <Icon name="external" size={14} /> Open output
              </button>
              <button className="btn btn-ghost btn-sm" onClick={() => api.openPath(lastMigrate.zipPath, true).catch(() => undefined)}>
                <Icon name="archive" size={14} /> Reveal ZIP
              </button>
            </div>
          </div>
          <div className="mini-stats">
            {(
              [
                ["Source files", lastMigrate.stats.source],
                ["Copied", lastMigrate.stats.copied],
                ...(lastMigrate.stats.baseFiles ? ([["Base files", lastMigrate.stats.baseFiles]] as [string, number][]) : []),
                ["Mapped", lastMigrate.stats.mapped],
                ["Unresolved", lastMigrate.stats.unmapped],
                ["Skipped", lastMigrate.stats.skipped],
                ["Collisions", lastMigrate.stats.collisions],
              ] as [string, number][]
            ).map(([label, value]) => (
              <div key={label} className="mini-stat">
                <span className="mini-stat-value">{fmtNumber(value)}</span>
                <span className="mini-stat-label">{label}</span>
              </div>
            ))}
          </div>
          {health && (
            <div className={`health-row ${health.v.errors > 0 || health.refs.missing.length > 0 ? "health-bad" : "health-good"}`}>
              <div className="health-head">
                <Icon name={health.v.errors > 0 || health.refs.missing.length > 0 ? "alert" : "check"} size={15} />
                <strong>Migration health check</strong>
                <span className={`badge ${health.v.errors > 0 || health.refs.missing.length > 0 ? "badge-warn" : "badge-ok"}`}>
                  {health.v.errors > 0 || health.refs.missing.length > 0
                    ? `${health.refs.missing.length} missing reference(s), ${health.v.errors} validation error(s)`
                    : "Clean — nothing missing"}
                </span>
              </div>
              <div className="muted small">
                Validation: {health.v.errors} error(s), {health.v.warnings} warning(s) · References:{" "}
                {fmtNumber(health.refs.references)} across {health.refs.files} JSON file(s), {health.refs.missing.length} missing
              </div>
              {health.refs.missing.length > 0 && (
                <details className="unresolved">
                  <summary>Show missing references ({health.refs.missing.length})</summary>
                  <div className="unresolved-list">
                    {health.refs.missing.slice(0, 200).map((m, i) => (
                      <div key={i}>
                        {m.file} — {m.reference} → {m.expected} ({m.kind})
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>
          )}
          {lastMigrate.unresolved.length > 0 && (
            <details className="unresolved">
              <summary>
                Unresolved files kept on legacy paths ({lastMigrate.unresolved.length})
              </summary>
              <div className="unresolved-list">
                {lastMigrate.unresolved.map((r) => (
                  <div key={r}>{r}</div>
                ))}
              </div>
            </details>
          )}
          {lastMigrate.incompatible && lastMigrate.incompatible.length > 0 && (
            <details className="unresolved">
              <summary>
                Legacy mob textures not carried over — modern model layout changed, vanilla will be used (
                {lastMigrate.incompatible.length})
              </summary>
              <div className="unresolved-list">
                {lastMigrate.incompatible.map((r) => (
                  <div key={r}>{r}</div>
                ))}
              </div>
            </details>
          )}
          <div className="migration-links">
            <span className="muted">
              ZIP: <span className="mono">{lastMigrate.zipPath}</span>
            </span>
            <span className="muted">
              Report: <span className="mono">{lastMigrate.reportPath}</span>
            </span>
          </div>
          <div className="card-foot-actions">
            <button className="btn btn-ghost btn-sm" onClick={() => navigate("validate")}>
              <Icon name="shield" size={14} /> Validate the migrated pack
            </button>
          </div>
        </div>
      )}

      <div className="card log-card">
        <LogPanel lines={log} onClear={clearLog} tall title="Workflow console" />
      </div>
    </div>
  );
}
