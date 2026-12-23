import { Icon, type IconName } from "../components/Icon";
import { useStudio, type PageId } from "../store";

const STEPS: { title: string; desc: string; page: PageId; icon: IconName; action: string }[] = [
  {
    title: "Select the pack",
    desc: "Pick the pack folder from the top bar. A legacy 1.12 pack is fine — migration comes next.",
    page: "workflow",
    icon: "folder",
    action: "Open workflow",
  },
  {
    title: "Run migration",
    desc: "Migrate rewrites legacy folder names and texture names to the modern 26.x layout, keeps unresolved files on legacy paths and writes a report plus a ZIP.",
    page: "workflow",
    icon: "workflow",
    action: "Run migration",
  },
  {
    title: "Validate & repair",
    desc: "Check pack.mcmeta, PNG decoding, JSON parsing, path naming, root files and the panorama cubemap. One-click repair removes broken panoramas and legacy folders after making a backup ZIP.",
    page: "validate",
    icon: "shield",
    action: "Validate pack",
  },
  {
    title: "Browse textures & GUI sheets",
    desc: "Preview every texture, inspect sizes and compare GUI sheets with vanilla 26.4.1 reference sizes. Resize to the target resolution — GUI, font and pack.png stay protected.",
    page: "textures",
    icon: "image",
    action: "Open textures",
  },
  {
    title: "Edit models",
    desc: "Edit model JSON with live validation, remap legacy texture paths in one file or across all models, or jump into Blockbench for visual editing.",
    page: "models",
    icon: "braces",
    action: "Open models",
  },
  {
    title: "Validate again & export",
    desc: "Run the validator one last time, then export a clean installable ZIP next to the pack folder. Install it in Minecraft and confirm it loads without errors.",
    page: "workflow",
    icon: "download",
    action: "Export pack",
  },
];

export default function Guide() {
  const { navigate } = useStudio();
  return (
    <div className="page">
      <div className="card intro-card">
        <div className="intro-icon">
          <Icon name="book" size={22} />
        </div>
        <div>
          <h3>Recommended workflow</h3>
          <p className="muted">
            The same order the Python studio used, now inside a single window. Destructive repairs always create a backup ZIP first.
          </p>
        </div>
      </div>

      <div className="guide-list">
        {STEPS.map((s, i) => (
          <div key={s.title} className="card guide-step">
            <span className="guide-num">{i + 1}</span>
            <span className="guide-icon">
              <Icon name={s.icon} size={18} />
            </span>
            <div className="guide-copy">
              <h3>{s.title}</h3>
              <p className="muted">{s.desc}</p>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => navigate(s.page)}>
              {s.action} <Icon name="chevron" size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
