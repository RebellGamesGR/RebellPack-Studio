import { useStudio } from "../store";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

export function ConfirmHost() {
  const { confirmReq, resolveConfirm } = useStudio();
  if (!confirmReq) return null;
  return (
    <Modal
      title={confirmReq.title}
      onClose={() => resolveConfirm(false)}
      footer={
        <>
          <button className="btn btn-ghost" onClick={() => resolveConfirm(false)}>
            {confirmReq.cancelLabel ?? "Cancel"}
          </button>
          <button
            className={confirmReq.danger ? "btn btn-danger" : "btn btn-primary"}
            onClick={() => resolveConfirm(true)}
          >
            {confirmReq.confirmLabel ?? "Continue"}
          </button>
        </>
      }
    >
      <p className="confirm-text">{confirmReq.message}</p>
    </Modal>
  );
}

export function ToastHost() {
  const { toast } = useStudio();
  if (!toast) return null;
  const icon = toast.kind === "ok" ? "check" : toast.kind === "error" ? "alert" : "info";
  return (
    <div className={`toast toast-${toast.kind}`} role="status">
      <Icon name={icon} size={16} />
      <span>{toast.text}</span>
    </div>
  );
}

export function UpdateHost() {
  const { update, appVersion, installUpdate, skipUpdate, dismissUpdate } = useStudio();
  const busy = update.status === "downloading" || update.status === "installing";
  const visible =
    update.status === "available" ||
    update.status === "downloading" ||
    update.status === "installing" ||
    (update.status === "error" && Boolean(update.version));
  if (!visible) return null;

  const pct = update.progress;
  const progressText =
    update.status === "installing"
      ? "Installing…"
      : pct === null || pct === undefined
        ? "Downloading…"
        : `Downloading… ${pct}%`;

  return (
    <Modal
      title={update.status === "error" ? "Update failed" : `Update available — v${update.version}`}
      onClose={busy ? undefined : dismissUpdate}
      footer={
        busy ? (
          <button className="btn btn-primary" disabled>
            {progressText}
          </button>
        ) : update.status === "error" ? (
          <>
            <button className="btn btn-ghost" onClick={dismissUpdate}>
              Close
            </button>
            <button className="btn btn-primary" onClick={() => void installUpdate()}>
              <Icon name="download" size={15} /> Try again
            </button>
          </>
        ) : (
          <>
            <button className="btn btn-ghost update-skip" onClick={skipUpdate} title="Don't notify me about this version again">
              Skip this version
            </button>
            <button className="btn btn-ghost" onClick={dismissUpdate}>
              Later
            </button>
            <button className="btn btn-primary" onClick={() => void installUpdate()}>
              <Icon name="download" size={15} /> Install update
            </button>
          </>
        )
      }
    >
      <div className="update-flow">
        <div className="update-versions">
          <span className="update-ver">v{appVersion || "?"}</span>
          <Icon name="chevron" size={15} />
          <span className="update-ver update-ver-new">v{update.version}</span>
        </div>
        {update.status === "error" ? (
          <p className="update-error">{update.error}</p>
        ) : (
          <>
            {update.notes && update.notes.trim() && <div className="update-notes">{update.notes}</div>}
            {busy && (
              <div className="update-progress">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct ?? 15}%` }} />
                </div>
                <p className="update-hint">
                  {update.status === "installing"
                    ? "The installer is running — the app restarts by itself when it finishes."
                    : "Downloading the update from GitHub Releases…"}
                </p>
              </div>
            )}
            {!busy && (
              <p className="update-hint">
                The update is downloaded from GitHub Releases, verified with the app's signature key and installed over the
                current version. Your packs and settings are not touched.
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

export function PackIntentModal() {
  const { intentPack, dismissIntent, unloadPack } = useStudio();
  if (!intentPack) return null;
  const { name, legacy } = intentPack;
  return (
    <Modal
      title={`What do you want to do with “${name}”?`}
      onClose={() => dismissIntent("browse")}
      footer={
        <>
          <button className="btn btn-ghost intent-close" onClick={unloadPack} title="Close the pack and return to no pack">
            Close pack
          </button>
          <button
            className={legacy ? "btn btn-ghost" : "btn btn-primary"}
            onClick={() => dismissIntent("browse")}
          >
            <Icon name="dashboard" size={15} /> Browse &amp; edit
          </button>
          <button
            className={legacy ? "btn btn-primary" : "btn btn-ghost"}
            onClick={() => dismissIntent("migrate")}
          >
            <Icon name="workflow" size={15} /> Migrate to 26.3
          </button>
        </>
      }
    >
      <div className="intent-body">
        {legacy && (
          <div className="banner-warn small">
            <Icon name="alert" size={14} /> This looks like a pre-1.13 (1.12) pack — old texture and model layout.
          </div>
        )}
        {legacy ? (
          <p className="confirm-text">
            <strong>Migrate to 26.3</strong> converts it into a modern pack in a new folder (recommended — Export and
            Deploy need the migrated copy). <strong>Browse &amp; edit</strong> opens the folder as it is, which is handy
            for a quick look or fixing something before migrating.
          </p>
        ) : (
          <p className="confirm-text">
            <strong>Browse &amp; edit</strong> opens the pack in the studio. <strong>Migrate to 26.3</strong> creates a
            fresh migrated copy in a new folder; the original is never touched.
          </p>
        )}
      </div>
    </Modal>
  );
}

export function WelcomeModal() {
  const { welcomeOpen, closeWelcome, selectPack } = useStudio();
  if (!welcomeOpen) return null;
  return (
    <Modal
      title="Welcome to RebellPack Studio"
      onClose={closeWelcome}
      footer={
        <>
          <button className="btn btn-ghost" onClick={closeWelcome}>
            Get started
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              closeWelcome();
              void selectPack();
            }}
          >
            <Icon name="folder" size={16} /> Select a pack
          </button>
        </>
      }
    >
      <p className="confirm-text">
        A workflow-oriented toolkit for Minecraft resource packs — no coding required.
      </p>
      <ol className="welcome-steps">
        <li>
          <span>1</span>Select your pack folder.
        </li>
        <li>
          <span>2</span>Use <strong>Migrate</strong> when porting an old 1.12 pack to the modern layout.
        </li>
        <li>
          <span>3</span><strong>Validate</strong> the pack and repair any issues found.
        </li>
        <li>
          <span>4</span>Browse and resize textures, edit models and inspect assets.
        </li>
        <li>
          <span>5</span><strong>Export</strong> a clean, installable ZIP.
        </li>
      </ol>
      <p className="welcome-note">
        <Icon name="shield" size={15} /> Every destructive repair action creates a backup ZIP first.
      </p>
    </Modal>
  );
}


export function JobCompleteModal() {
  const { jobDone, dismissJobDone, exitJob } = useStudio();
  if (!jobDone) return null;
  const { title, message, actions } = jobDone;
  return (
    <Modal
      title={title}
      onClose={dismissJobDone}
      footer={
        <>
          <button
            className="btn btn-ghost intent-close"
            onClick={() => {
              dismissJobDone();
              exitJob();
            }}
          >
            Close
          </button>
          {actions.map((a, i) => (
            <button
              key={i}
              className={a.primary ? "btn btn-primary" : "btn btn-ghost"}
              onClick={() => {
                dismissJobDone();
                void a.run();
              }}
            >
              {a.label}
            </button>
          ))}
        </>
      }
    >
      <div className="intent-body">
        <p className="confirm-text">{message ?? "The job is complete."}</p>
        <p className="muted small">Pick what to do next, or close to go back to the home screen.</p>
      </div>
    </Modal>
  );
}
