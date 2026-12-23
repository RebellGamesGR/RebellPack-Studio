import type { PageId } from "../store";
import { Icon, type IconName } from "./Icon";

export type Step = {
  title: string;
  desc: string;
  page: PageId;
  icon: IconName;
  state?: "done" | "todo" | "active";
};

export function Stepper({
  steps,
  onStep,
  compact,
}: {
  steps: Step[];
  onStep: (page: PageId) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "stepper stepper-compact" : "stepper"}>
      {steps.map((s, i) => (
        <button
          key={s.title}
          className={`step step-${s.state ?? "todo"}`}
          onClick={() => onStep(s.page)}
          title={s.desc}
        >
          <span className="step-num">
            {s.state === "done" ? <Icon name="check" size={15} /> : i + 1}
          </span>
          <span className="step-copy">
            <span className="step-title">{s.title}</span>
            {!compact && <span className="step-desc">{s.desc}</span>}
          </span>
          <Icon name="chevron" size={14} className="step-arrow" />
        </button>
      ))}
    </div>
  );
}

export function defaultSteps(flags: {
  hasPack: boolean;
  validatedClean: boolean;
  migrateDone?: boolean;
}): Step[] {
  return [
    {
      title: "Select pack",
      desc: "Choose a resource pack folder to work on",
      page: "workflow",
      icon: "folder",
      state: flags.hasPack ? "done" : "active",
    },
    {
      title: "Migrate",
      desc: "Port a legacy 1.12 pack to 26.x layout",
      page: "workflow",
      icon: "workflow",
      state: flags.migrateDone ? "done" : "todo",
    },
    {
      title: "Validate & repair",
      desc: "Check PNGs, JSON, metadata and panorama; fix issues",
      page: "validate",
      icon: "shield",
      state: flags.validatedClean ? "done" : flags.hasPack ? "active" : "todo",
    },
    {
      title: "Browse & edit",
      desc: "Preview textures, resize, edit models, inspect assets",
      page: "textures",
      icon: "image",
      state: "todo",
    },
    {
      title: "Export ZIP",
      desc: "Build a clean, installable resource pack archive",
      page: "workflow",
      icon: "download",
      state: "todo",
    },
  ];
}
