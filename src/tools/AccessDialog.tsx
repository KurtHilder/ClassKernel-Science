import { KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import Modal from "../components/Modal";
import Icon from "../components/Icon";
import GitHubMark from "../components/GitHubMark";
import { useApp } from "../store/appStore";
import { useAccess } from "./accessStore";
import { countEvent } from "./analytics";
import { CONTACT_EMAIL, ISSUES_URL, REPO_URL, requestMailto } from "./contact";
import PrivacyNotice from "./PrivacyNotice";
import "./access.css";

// The full toolbox's pop-up (ClassKernel Science's own): Log in with the access
// password, or Request access (email the creator, or GitHub). One dialog with
// two steps, so that closing it hands the focus back to whatever opened it.

export type AccessStep = "login" | "request";

export default function AccessDialog({
  start,
  toolName,
  onUnlocked,
  onClose,
}: {
  start: AccessStep;
  /** The locked tool that was tapped, if one was. */
  toolName?: string;
  onUnlocked: () => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<AccessStep>(start);
  const [privacy, setPrivacy] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const firstStep = useRef(true);

  useEffect(() => {
    if (step === "request") countEvent("request-access");
    // Moving between the steps: the focus goes to the new step's first control (the dialog does it on opening).
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    body.current?.querySelector<HTMLElement>("input, a[href], button")?.focus();
  }, [step]);

  return (
    <>
      <Modal title={step === "login" ? "Unlock the full toolbox" : "Request full access"} onClose={onClose} className="access-dialog">
        <div ref={body}>
          {step === "login" ? (
            <LogIn toolName={toolName} onUnlocked={onUnlocked} onRequest={() => setStep("request")} onClose={onClose} />
          ) : (
            <RequestAccess toolName={toolName} onBack={() => setStep("login")} onClose={onClose} onPrivacy={() => setPrivacy(true)} />
          )}
        </div>
      </Modal>
      {/* On top of this dialog; closing it comes back here. */}
      {privacy && <PrivacyNotice onClose={() => setPrivacy(false)} />}
    </>
  );
}

function LogIn({
  toolName,
  onUnlocked,
  onRequest,
  onClose,
}: {
  toolName?: string;
  onUnlocked: () => void;
  onRequest: () => void;
  onClose: () => void;
}) {
  const unlock = useAccess((a) => a.unlock);
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const [checking, setChecking] = useState(false);
  const [problem, setProblem] = useState<"wrong" | "no-check" | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const fieldId = useId();
  const errorId = useId();

  const submit = async () => {
    if (!text.trim() || checking) return;
    // The hash is slow on purpose (src/tools/access.ts): a moment's "Checking…".
    setChecking(true);
    let right: boolean;
    try {
      right = await unlock(text);
    } catch {
      setChecking(false);
      setProblem("no-check");
      return;
    }
    if (right) {
      countEvent("unlocked");
      onUnlocked();
      return;
    }
    setChecking(false);
    setProblem("wrong");
    field.current?.select();
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    // Closing hands the focus back to what opened the dialog while this key press is
    // still going; left alone, it would press that too (as in AppDialog).
    e.preventDefault();
    submit();
  };

  return (
    <>
      <p className="access-lead">
        {toolName ? (
          <>
            <b>{toolName}</b> is part of the full toolbox.
          </>
        ) : (
          "The greyed-out tools are part of the full toolbox."
        )}{" "}
        Type the access password to open every tool on this device.
      </p>
      <label className="access-label" htmlFor={fieldId}>
        Access password
      </label>
      <div className="access-field">
        <input
          id={fieldId}
          ref={field}
          autoFocus
          type={shown ? "text" : "password"}
          value={text}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          readOnly={checking}
          aria-invalid={problem === "wrong" || undefined}
          aria-describedby={problem ? errorId : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setProblem(null);
          }}
          onKeyDown={onKey}
        />
        <button
          type="button"
          className="icon-btn access-reveal"
          aria-pressed={shown}
          aria-label={shown ? "Hide the password" : "Show the password"}
          title={shown ? "Hide the password" : "Show the password"}
          onClick={() => setShown((s) => !s)}
        >
          <Icon name={shown ? "visibility_off" : "visibility"} size={20} />
        </button>
      </div>
      {problem && (
        <p id={errorId} className="access-error" role="alert">
          {problem === "wrong"
            ? "That password isn't right. Check the capitals and symbols."
            : "This browser can't check a password on this connection. Open the site from its https:// address."}
        </p>
      )}
      <p className="access-note">No password yet? You can ask for one.</p>
      <div className="actions access-actions">
        <button type="button" className="text access-ask" onClick={onRequest}>
          Request access
        </button>
        <span className="access-gap" />
        <button type="button" onClick={onClose}>
          Close
        </button>
        <button type="button" className="primary" disabled={!text.trim() || checking} onClick={submit}>
          {checking ? "Checking…" : "Unlock"}
        </button>
      </div>
    </>
  );
}

function RequestAccess({
  toolName,
  onBack,
  onClose,
  onPrivacy,
}: {
  toolName?: string;
  onBack: () => void;
  onClose: () => void;
  onPrivacy: () => void;
}) {
  const showToast = useApp((s) => s.showToast);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      showToast(`Copied: ${CONTACT_EMAIL}`);
    } catch {
      // No clipboard here (an older browser, or the page not on https): the address is on screen to copy by hand.
      showToast(`Couldn't copy it. The address is ${CONTACT_EMAIL}`);
    }
  };

  return (
    <>
      <div className="access-copy">
        <p>
          ClassKernel Science is a work in progress, built by a Physical Sciences teacher. The free tools are open to
          everyone; the full toolbox is shared by invitation while it is being developed.
        </p>
        <p>
          To ask for access, email me from your school or organisation's email address (or include it in your email). I
          won't use it for anything else. I'll simply reply to start a conversation, because I'd love your input: what
          you need, what you'd change, and what you'd like added. If you're a learner under 18, please ask your teacher
          to request access instead.
        </p>
        <p className="access-fine">
          Access is at the creator's discretion and may not be granted while the project is in development.
        </p>
      </div>

      <div className="access-links">
        <a className="access-link primary" href={requestMailto(toolName)} onClick={() => countEvent("email-creator")}>
          <Icon name="mail" size={20} /> Email the creator
        </a>
        <button type="button" className="access-link" onClick={() => void copy()}>
          <Icon name="content_copy" size={20} /> Copy address
        </button>
        <a
          className="access-link"
          href={ISSUES_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => countEvent("github")}
        >
          <GitHubMark size={20} /> Request or report on GitHub
        </a>
      </div>
      <p className="access-address">
        <span className="muted">Email:</span> <span className="access-email">{CONTACT_EMAIL}</span>
      </p>

      <div className="access-open">
        <p>
          <b>Open source.</b> The code is free under the MIT licence and on GitHub. Feature requests and problems are
          best raised there as GitHub issues (I prefer that), though email is fine too.
        </p>
        <p className="access-small-links">
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
            View the source code
          </a>
          {" · "}
          <button type="button" className="access-inline" onClick={onPrivacy}>
            How I handle your details
          </button>
        </p>
      </div>

      <div className="actions access-actions">
        <button type="button" className="text" onClick={onBack}>
          <Icon name="arrow_back" size={20} /> Back to log in
        </button>
        <span className="access-gap" />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </>
  );
}
