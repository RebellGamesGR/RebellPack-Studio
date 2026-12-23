import { useEffect, useRef } from "react";
import type { LogLine } from "../store";
import { Icon } from "./Icon";

export function LogPanel({
  lines,
  onClear,
  tall,
  title = "Activity",
}: {
  lines: LogLine[];
  onClear?: () => void;
  tall?: boolean;
  title?: string;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);

  return (
    <div className={tall ? "log-panel log-tall" : "log-panel"}>
      <div className="log-head">
        <span className="log-title">
          <Icon name="clock" size={14} /> {title}
        </span>
        {onClear && (
          <button className="btn btn-ghost btn-sm" onClick={onClear}>
            <Icon name="trash" size={14} /> Clear
          </button>
        )}
      </div>
      <div className="log-body" ref={bodyRef}>
        {lines.length === 0 ? (
          <div className="log-empty">No activity yet. Actions you run are logged here.</div>
        ) : (
          lines.map((l) => (
            <div key={l.id} className={`log-line log-${l.kind}`}>
              <span className="log-time">{l.time}</span>
              <span className="log-text">{l.text}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
