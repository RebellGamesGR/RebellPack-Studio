import type { IconName } from "../components/Icon";
import { Icon } from "../components/Icon";
import { baseName, fmtNumber } from "../api";
import { useStudio, type JobKind } from "../store";

const CARDS: { kind: JobKind; icon: IconName; title: string; desc: string }[] = [
  {
    kind: "migrate",
    icon: "workflow",
    title: "Migrate an older pack",
    desc: "Convert a 1.8–1.12 pack into the modern 26.x layout. The original folder is never changed.",
  },
  {
    kind: "create",
    icon: "plus",
    title: "Create a new pack",
    desc: "Start from an empty template, from the official vanilla textures, or from another pack.",
  },
  {
    kind: "edit",
    icon: "pencil",
    title: "Open and edit a pack",
    desc: "Textures, models, item definitions, GUI sheets and pack info — with a visual editor.",
  },
  {
    kind: "validate",
    icon: "shield",
    title: "Validate a pack",
    desc: "Check a pack for errors and missing references, then fix what can be fixed safely.",
  },
  {
    kind: "version",
    icon: "sliders",
    title: "Change a pack's version",
    desc: "Update a modern pack to the current 26.x format numbers, or migrate an old one.",
  },
];

export default function Home() {
  const { packDir, summary, config, job, startJob, setAdvanced, selectPack, importPack, unloadPack } = useStudio();
  const recent = (config?.recent_packs ?? []).filter((p) => p !== packDir).slice(0, 6);
  const healthy = summary ? summary.errors === 0 : false;

  const begin = (kind: JobKind) => {
    startJob(kind);
    if (kind === "edit" && !packDir) void selectPack();
  };

  return (
    <div className="page home-page">
      <section className="card home-hero">
        <div className="home-hero-copy">
          <h2>What do you want to do?</h2>
          <p className="muted">
            Pick a job and the studio shows only the tools for it. You can change job at any time, or open every tool
            with <strong>Show all tools</strong>.
          </p>
        </div>
        <div className="job-grid">
          {CARDS.map((c) => (
            <button key={c.kind} className={`job-card ${job === c.kind ? "active" : ""}`} onClick={() => begin(c.kind)}>
              <span className="job-icon">
                <Icon name={c.icon} size={22} />
              </span>
              <span className="job-card-copy">
                <span className="job-card-title">{c.title}</span>
                <span className="job-card-desc">{c.desc}</span>
              </span>
              <Icon name="chevron" size={15} className="job-card-arrow" />
            </button>
          ))}
        </div>
      </section>

      {packDir && (
        <section className="card home-pack">
          <div className="card-head">
            <div>
              <h3>Current pack</h3>
              <p className="muted small mono">{packDir}</p>
            </div>
            <span className={`badge ${healthy ? "badge-ok" : "badge-warn"}`}>
              {summary ? (healthy ? "Healthy" : `${summary.errors} error(s)`) : "Scanning…"}
            </span>
          </div>
          <div className="home-pack-row">
            <span className="home-pack-name">{summary?.name || baseName(packDir)}</span>
            {summary && (
              <span className="muted small">
                {fmtNumber(summary.files)} files · {fmtNumber(summary.pngs)} image{summary.pngs === 1 ? "" : "s"} ·{" "}
                {summary.warnings} warning{summary.warnings === 1 ? "" : "s"}
              </span>
            )}
            <span className="spacer" />
            <button className="btn btn-primary btn-sm" onClick={() => begin("edit")}>
              <Icon name="pencil" size={14} /> Open the editors
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => begin("validate")}>
              <Icon name="shield" size={14} /> Validate
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => begin("version")}>
              <Icon name="sliders" size={14} /> Version
            </button>
            <button className="btn btn-ghost btn-sm" onClick={unloadPack} title="Close the pack">
              <Icon name="close" size={14} /> Close pack
            </button>
          </div>
        </section>
      )}

      {recent.length > 0 && (
        <section className="card home-recent">
          <div className="card-head">
            <div>
              <h3>Open recent</h3>
              <p className="muted small">Jump straight back into a pack you worked on.</p>
            </div>
          </div>
          <div className="recent-list">
            {recent.map((p) => (
              <button key={p} className="recent-row" onClick={() => importPack(p)} title={p}>
                <Icon name="folder" size={16} />
                <span className="recent-copy">
                  <span className="recent-name">{baseName(p)}</span>
                  <span className="recent-path mono">{p}</span>
                </span>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="home-advanced">
        <p className="muted small">
          Already know the studio?{" "}
          <button className="link-btn" onClick={() => setAdvanced(true)}>
            Show every tool
          </button>{" "}
          — the full sidebar comes back and stays on for next time.
        </p>
      </section>
    </div>
  );
}
