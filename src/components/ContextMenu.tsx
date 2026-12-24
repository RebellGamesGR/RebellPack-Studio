import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | { sep: true }
  | { label: string; icon?: IconName; danger?: boolean; disabled?: boolean; onClick: () => void };

type MenuState = { x: number; y: number; items: MenuItem[] } | null;

/** Right-click menu state for one page. Attach `onContextMenu={(e) => open(e, items)}` to rows. */
export function useContextMenu() {
  const [menu, setMenu] = useState<MenuState>(null);
  const open = useCallback((e: { clientX: number; clientY: number; preventDefault: () => void }, items: MenuItem[]) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY, items });
  }, []);
  const close = useCallback(() => setMenu(null), []);
  return { menu, open, close };
}

export function ContextMenuView({ menu, onClose }: { menu: MenuState; onClose: () => void }) {
  useEffect(() => {
    if (!menu) return;
    const onDown = () => onClose();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onDown);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onDown);
    };
  }, [menu, onClose]);

  if (!menu) return null;
  const itemH = 32;
  const height = menu.items.reduce((n, it) => n + ("sep" in it ? 9 : itemH), 12);
  const width = 224;
  const x = Math.max(6, Math.min(menu.x, window.innerWidth - width - 6));
  const y = Math.max(6, Math.min(menu.y, window.innerHeight - height - 6));

  return (
    <div
      className="ctx-menu"
      style={{ left: x, top: y, width }}
      role="menu"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((it, i) =>
        "sep" in it ? (
          <div key={`sep-${i}`} className="ctx-sep" />
        ) : (
          <button
            key={it.label}
            className={`ctx-item ${it.danger ? "ctx-danger" : ""}`}
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick();
            }}
          >
            {it.icon ? <Icon name={it.icon} size={14} /> : <span className="ctx-icon-pad" />}
            <span className="ellipsis">{it.label}</span>
          </button>
        ),
      )}
    </div>
  );
}

/** Copy text to the clipboard with a fallback for webviews where the async API is blocked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}
