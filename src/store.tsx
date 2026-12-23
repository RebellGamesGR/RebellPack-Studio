import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api, baseName, errText, pickFolder, type Config, type PackSummary, type ValidateResult } from "./api";

export type PageId =
  | "dashboard"
  | "workflow"
  | "tools"
  | "validate"
  | "textures"
  | "models"
  | "inspector"
  | "gui"
  | "repair"
  | "backups"
  | "template"
  | "guide"
  | "about";

export type LogKind = "info" | "ok" | "warn" | "error" | "cmd";
export type LogLine = { id: number; time: string; kind: LogKind; text: string };

export type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

export type ToastKind = "ok" | "error" | "info";
export type Toast = { id: number; text: string; kind: ToastKind };

const DEFAULT_CONFIG: Config = { last_pack: "", dark_mode: true, welcome_seen: false };

type StudioContextValue = {
  page: PageId;
  navigate: (page: PageId) => void;

  config: Config | null;
  updateConfig: (patch: Partial<Config>) => void;
  dark: boolean;
  toggleTheme: () => void;

  packDir: string;
  setPackDir: (dir: string) => void;
  selectPack: () => Promise<void>;

  summary: PackSummary | null;
  summaryLoading: boolean;
  refreshSummary: () => Promise<void>;

  validation: ValidateResult | null;
  validationLoading: boolean;
  runValidate: (dir?: string) => Promise<ValidateResult | null>;

  log: LogLine[];
  addLog: (text: string, kind?: LogKind) => void;
  clearLog: () => void;

  status: string;
  setStatus: (text: string) => void;
  busy: boolean;
  run: <T>(label: string, fn: () => Promise<T>) => Promise<T | undefined>;

  confirmReq: ConfirmOptions | null;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  resolveConfirm: (ok: boolean) => void;

  toast: Toast | null;
  showToast: (text: string, kind?: ToastKind) => void;

  welcomeOpen: boolean;
  openWelcome: () => void;
  closeWelcome: () => void;
};

const StudioContext = createContext<StudioContextValue | null>(null);

function clock(): string {
  return new Date().toLocaleTimeString("en-GB", { hour12: false });
}

export function StudioProvider({ children }: { children: ReactNode }) {
  const [page, setPage] = useState<PageId>("dashboard");
  const [config, setConfig] = useState<Config | null>(null);
  const [packDir, setPackDirState] = useState("");
  const [summary, setSummary] = useState<PackSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [validation, setValidation] = useState<ValidateResult | null>(null);
  const [validationLoading, setValidationLoading] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [status, setStatus] = useState("Ready");
  const [busyCount, setBusyCount] = useState(0);
  const [confirmReq, setConfirmReq] = useState<ConfirmOptions | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [welcomeOpen, setWelcomeOpen] = useState(false);

  const idRef = useRef(1);
  const configRef = useRef<Config | null>(null);
  const packDirRef = useRef("");
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null);
  const toastTimer = useRef<number | null>(null);

  const addLog = useCallback((text: string, kind: LogKind = "info") => {
    const line: LogLine = { id: idRef.current++, time: clock(), kind, text };
    setLog((prev) => [...prev.slice(-499), line]);
  }, []);

  const showToast = useCallback((text: string, kind: ToastKind = "info") => {
    setToast({ id: idRef.current++, text, kind });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  }, []);

  const updateConfig = useCallback(
    (patch: Partial<Config>) => {
      const next: Config = { ...(configRef.current ?? DEFAULT_CONFIG), ...patch };
      configRef.current = next;
      setConfig(next);
      api.saveConfig(next).catch((e) => addLog(`Could not save settings: ${errText(e)}`, "warn"));
    },
    [addLog],
  );

  // ---- initial load ----
  useEffect(() => {
    api
      .getConfig()
      .then((cfg) => {
        configRef.current = cfg;
        setConfig(cfg);
        if (cfg.last_pack) {
          const clean = cfg.last_pack.replace(/[\\/]+$/, "");
          packDirRef.current = clean;
          setPackDirState(clean);
        }
        if (!cfg.welcome_seen) setWelcomeOpen(true);
      })
      .catch((e) => {
        addLog(`Could not load settings: ${errText(e)}`, "warn");
        configRef.current = DEFAULT_CONFIG;
        setConfig(DEFAULT_CONFIG);
      });
  }, [addLog]);

  const dark = config?.dark_mode ?? true;
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);

  // ---- analyze when the pack changes ----
  useEffect(() => {
    if (!packDir) {
      setSummary(null);
      setValidation(null);
      return;
    }
    let cancelled = false;
    setValidation(null);
    setSummaryLoading(true);
    setStatus(`Scanning ${baseName(packDir)} …`);
    api
      .analyzePack(packDir)
      .then((s) => {
        if (cancelled) return;
        setSummary(s);
        setStatus("Ready");
      })
      .catch((e) => {
        if (cancelled) return;
        addLog(`Could not analyse pack: ${errText(e)}`, "error");
        setStatus("Could not analyse the selected pack");
      })
      .finally(() => {
        if (!cancelled) setSummaryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [packDir, addLog]);

  const refreshSummary = useCallback(async () => {
    const dir = packDirRef.current;
    if (!dir) return;
    try {
      const s = await api.analyzePack(dir);
      setSummary(s);
    } catch (e) {
      addLog(`Could not analyse pack: ${errText(e)}`, "error");
    }
  }, [addLog]);

  const applyPackDir = useCallback(
    (dir: string) => {
      const clean = dir.replace(/[\\/]+$/, "");
      packDirRef.current = clean;
      setPackDirState(clean);
      updateConfig({ last_pack: clean });
    },
    [updateConfig],
  );

  const setPackDir = useCallback(
    (dir: string) => {
      applyPackDir(dir);
      addLog(`Pack selected: ${dir}`, "cmd");
      setStatus(`Pack selected: ${baseName(dir)}`);
    },
    [applyPackDir, addLog],
  );

  const selectPack = useCallback(async () => {
    try {
      const dir = await pickFolder("Select a Minecraft resource pack folder");
      if (!dir) return;
      setPackDir(dir);
      showToast(`Selected ${baseName(dir)}`, "ok");
    } catch (e) {
      showToast(errText(e), "error");
    }
  }, [setPackDir, showToast]);

  const run = useCallback(
    async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
      setBusyCount((c) => c + 1);
      setStatus(label);
      try {
        return await fn();
      } catch (e) {
        const msg = errText(e);
        addLog(`Error: ${msg}`, "error");
        showToast(msg, "error");
        setStatus("Error — see the log");
        return undefined;
      } finally {
        setBusyCount((c) => Math.max(0, c - 1));
      }
    },
    [addLog, showToast],
  );

  const runValidate = useCallback(
    async (dir?: string): Promise<ValidateResult | null> => {
      const target = dir ?? packDirRef.current;
      if (!target) {
        showToast("Select a pack folder first", "error");
        return null;
      }
      addLog(`Validating ${target} …`, "cmd");
      setValidationLoading(true);
      try {
        const res = await run("Validating pack…", async () => {
          const r = await api.validatePack(target);
          if (target === packDirRef.current) {
            setValidation(r);
            setSummary((prev) =>
              prev
                ? {
                    ...prev,
                    errors: r.errors,
                    warnings: r.warnings,
                    files: r.files,
                    pngs: r.pngs,
                    healthy: r.errors === 0,
                  }
                : prev,
            );
          }
          addLog(r.summary, r.errors > 0 ? "error" : r.warnings > 0 ? "warn" : "ok");
          setStatus(
            r.errors > 0
              ? `Validation: ${r.errors} error(s), ${r.warnings} warning(s)`
              : `Validation passed — ${r.warnings} warning(s)`,
          );
          return r;
        });
        return res ?? null;
      } finally {
        setValidationLoading(false);
      }
    },
    [addLog, run, showToast],
  );

  const confirm = useCallback(
    (opts: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        confirmResolver.current = resolve;
        setConfirmReq(opts);
      }),
    [],
  );

  const resolveConfirm = useCallback((ok: boolean) => {
    setConfirmReq(null);
    confirmResolver.current?.(ok);
    confirmResolver.current = null;
  }, []);

  const navigate = useCallback((p: PageId) => setPage(p), []);

  const toggleTheme = useCallback(() => {
    updateConfig({ dark_mode: !(configRef.current?.dark_mode ?? true) });
  }, [updateConfig]);

  const openWelcome = useCallback(() => setWelcomeOpen(true), []);
  const closeWelcome = useCallback(() => {
    setWelcomeOpen(false);
    updateConfig({ welcome_seen: true });
  }, [updateConfig]);

  const clearLog = useCallback(() => setLog([]), []);

  const value = useMemo<StudioContextValue>(
    () => ({
      page,
      navigate,
      config,
      updateConfig,
      dark,
      toggleTheme,
      packDir,
      setPackDir,
      selectPack,
      summary,
      summaryLoading,
      refreshSummary,
      validation,
      validationLoading,
      runValidate,
      log,
      addLog,
      clearLog,
      status,
      setStatus,
      busy: busyCount > 0,
      run,
      confirmReq,
      confirm,
      resolveConfirm,
      toast,
      showToast,
      welcomeOpen,
      openWelcome,
      closeWelcome,
    }),
    [
      page, navigate, config, updateConfig, dark, toggleTheme, packDir, setPackDir, selectPack,
      summary, summaryLoading, refreshSummary, validation, validationLoading, runValidate,
      log, addLog, clearLog, status, busyCount, run, confirmReq, confirm, resolveConfirm,
      toast, showToast, welcomeOpen, openWelcome, closeWelcome,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}
