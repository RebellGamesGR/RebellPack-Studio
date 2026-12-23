import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { api, baseName, errText, getAppVersion, pickFolder, type Config, type PackSummary, type ValidateResult } from "./api";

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
  | "about"
  | "editor"
  | "hygiene"
  | "vanilla"
  | "deploy";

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

export type UpdateStatus = "idle" | "checking" | "available" | "downloading" | "installing" | "uptodate" | "error";
export type UpdateInfo = {
  status: UpdateStatus;
  version?: string;
  notes?: string;
  date?: string;
  /** Download progress in percent, or null when the server sent no content length. */
  progress?: number | null;
  error?: string;
};

const DEFAULT_CONFIG: Config = {
  last_pack: "",
  dark_mode: true,
  welcome_seen: false,
  auto_check_updates: true,
  skip_version: "",
  custom_resourcepacks: "",
};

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
  /** Selected/imported pack, with an "what do you want to do?" prompt shown to the user. */
  importPack: (dir: string) => void;
  unloadPack: () => void;
  intentPack: { dir: string; name: string; legacy: boolean } | null;
  dismissIntent: (action?: "browse" | "migrate") => void;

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

  /** Texture the Browser asked the Texture Editor to open (pack-relative), cleared once consumed. */
  pendingTexture: string | null;
  setPendingTexture: (rel: string | null) => void;

  appVersion: string;
  update: UpdateInfo;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  installUpdate: () => Promise<void>;
  skipUpdate: () => void;
  dismissUpdate: () => void;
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
  const [pendingTexture, setPendingTexture] = useState<string | null>(null);
  const [intentPack, setIntentPack] = useState<{ dir: string; name: string; legacy: boolean } | null>(null);
  const [appVersion, setAppVersion] = useState("");
  const [update, setUpdate] = useState<UpdateInfo>({ status: "idle" });

  const idRef = useRef(1);
  const configRef = useRef<Config | null>(null);
  const packDirRef = useRef("");
  const confirmResolver = useRef<((ok: boolean) => void) | null>(null);
  const toastTimer = useRef<number | null>(null);
  const updateRef = useRef<Update | null>(null);
  const autoCheckedRef = useRef(false);
  const appVersionRef = useRef("");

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

  // Every import asks the user what they want to do with the pack (browse, migrate, close).
  const importPack = useCallback(
    (dir: string) => {
      applyPackDir(dir);
      addLog(`Pack selected: ${dir}`, "cmd");
      setStatus(`Pack selected: ${baseName(dir)}`);
      api
        .isLegacyPack(dir)
        .then((legacy) => setIntentPack({ dir, name: baseName(dir), legacy }))
        .catch(() => setIntentPack({ dir, name: baseName(dir), legacy: false }));
    },
    [applyPackDir, addLog],
  );

  const dismissIntent = useCallback((action?: "browse" | "migrate") => {
    setIntentPack(null);
    if (action === "migrate") setPage("workflow");
  }, []);

  const unloadPack = useCallback(() => {
    applyPackDir("");
    setSummary(null);
    setValidation(null);
    setIntentPack(null);
    addLog("Pack closed", "info");
    setStatus("No pack loaded");
  }, [applyPackDir, addLog]);

  const selectPack = useCallback(async () => {
    try {
      const dir = await pickFolder("Select a Minecraft resource pack folder");
      if (!dir) return;
      importPack(dir);
    } catch (e) {
      showToast(errText(e), "error");
    }
  }, [importPack, showToast]);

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

  // ---- app version + updates (GitHub Releases updater) ----
  useEffect(() => {
    getAppVersion().then((v) => {
      appVersionRef.current = v;
      setAppVersion(v);
    });
  }, []);

  const checkForUpdates = useCallback(
    async (silent = false) => {
      if (!silent) {
        setUpdate((prev) => (prev.status === "downloading" || prev.status === "installing" ? prev : { status: "checking" }));
        setStatus("Checking for updates…");
      }
      try {
        const found = await check();
        if (found) {
          // A version skipped from the startup prompt is ignored until the next version appears.
          if (silent && configRef.current?.skip_version && configRef.current.skip_version === found.version) {
            found.close().catch(() => undefined);
            setUpdate({ status: "idle" });
            return;
          }
          updateRef.current = found;
          setUpdate({ status: "available", version: found.version, notes: found.body ?? "", date: found.date });
          addLog(`Update available: v${found.version}`, "info");
          if (!silent) setStatus(`Update available: v${found.version}`);
        } else {
          updateRef.current = null;
          setUpdate({ status: "uptodate" });
          if (!silent) {
            setStatus(`Up to date — v${appVersionRef.current || "?"} is the latest version`);
            showToast("You're on the latest version", "ok");
          }
        }
      } catch (e) {
        const msg = errText(e);
        if (silent) {
          setUpdate((prev) => (prev.status === "checking" ? { status: "idle" } : prev));
        } else {
          setUpdate({ status: "error", error: msg });
          setStatus("Update check failed");
          showToast(`Update check failed: ${msg}`, "error");
        }
      }
    },
    [addLog, setStatus, showToast],
  );

  const installUpdate = useCallback(async () => {
    const found = updateRef.current;
    if (!found) return;
    if (configRef.current?.skip_version) updateConfig({ skip_version: "" });
    setUpdate((prev) => ({ ...prev, status: "downloading", progress: 0 }));
    setStatus(`Downloading update v${found.version}…`);
    let total = 0;
    let done = 0;
    try {
      await found.downloadAndInstall((event) => {
        if (event.event === "Started") {
          total = event.data.contentLength ?? 0;
        } else if (event.event === "Progress") {
          done += event.data.chunkLength;
          const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
          setUpdate((prev) => ({ ...prev, status: "downloading", progress: pct }));
        } else if (event.event === "Finished") {
          setUpdate((prev) => ({ ...prev, status: "installing", progress: 100 }));
        }
      });
      addLog(`Update v${found.version} installed — restarting`, "ok");
      setStatus(`Update installed — restarting to v${found.version}`);
      try {
        await relaunch();
      } catch {
        /* on Windows the installer may already have restarted the app */
      }
    } catch (e) {
      const msg = errText(e);
      addLog(`Update failed: ${msg}`, "error");
      setUpdate({ status: "error", version: found.version, error: msg });
      setStatus("Update failed");
      showToast(`Update failed: ${msg}`, "error");
    }
  }, [addLog, setStatus, showToast, updateConfig]);

  const skipUpdate = useCallback(() => {
    const version = updateRef.current?.version ?? update.version;
    if (version) {
      updateConfig({ skip_version: version });
      addLog(`Skipped update v${version} — you'll be notified about later versions`, "info");
      showToast(`Skipped v${version} — later versions will still be offered`, "info");
    }
    updateRef.current?.close().catch(() => undefined);
    updateRef.current = null;
    setUpdate({ status: "idle" });
  }, [addLog, showToast, update.version, updateConfig]);

  const dismissUpdate = useCallback(() => {
    updateRef.current?.close().catch(() => undefined);
    updateRef.current = null;
    setUpdate({ status: "idle" });
  }, []);

  // Silent check a couple of seconds after startup (once), unless disabled in settings.
  const configLoaded = config !== null;
  useEffect(() => {
    if (!configLoaded || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    if (configRef.current?.auto_check_updates === false) return;
    window.setTimeout(() => {
      void checkForUpdates(true);
    }, 2000);
  }, [configLoaded, checkForUpdates]);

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
      importPack,
      unloadPack,
      intentPack,
      dismissIntent,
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
      pendingTexture,
      setPendingTexture,
      appVersion,
      update,
      checkForUpdates,
      installUpdate,
      skipUpdate,
      dismissUpdate,
    }),
    [
      page, navigate, config, updateConfig, dark, toggleTheme, packDir, setPackDir, selectPack,
      importPack, unloadPack, intentPack, dismissIntent, summary, summaryLoading, refreshSummary, validation, validationLoading, runValidate,
      log, addLog, clearLog, status, busyCount, run, confirmReq, confirm, resolveConfirm,
      toast, showToast, welcomeOpen, openWelcome, closeWelcome, pendingTexture,
      appVersion, update, checkForUpdates, installUpdate, skipUpdate, dismissUpdate,
    ],
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error("useStudio must be used inside StudioProvider");
  return ctx;
}
