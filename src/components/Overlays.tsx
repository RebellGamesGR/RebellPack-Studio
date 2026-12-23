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
