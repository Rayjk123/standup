import { useEffect, useState } from "react";
import { theme } from "./theme";

const MAX_SELECTED_NOTES = 100;

interface Candidate {
  id: string;
  title: string;
  slug: string;
}

export function ProjectKnowledgeOffer({
  projectId,
  projectName,
  afterRegistration = false,
  onFinish,
}: {
  projectId: string;
  projectName: string;
  afterRegistration?: boolean;
  onFinish: () => void;
}) {
  const [docs, setDocs] = useState<Candidate[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const base = `/api/projects/${encodeURIComponent(projectId)}`;

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(false);
    void (async () => {
      try {
        const response = await fetch(`${base}/knowledge-link-candidates`, { signal: controller.signal });
        if (!response.ok) throw new Error("Knowledge lookup failed");
        const data: { docs: Candidate[] } = await response.json();
        if (controller.signal.aborted) return;
        setDocs(data.docs);
        setSelected([]);
      } catch {
        if (!controller.signal.aborted) setLoadError(true);
      }
    })();
    return () => controller.abort();
  }, [base, retry]);

  useEffect(() => {
    if (afterRegistration && docs?.length === 0) onFinish();
  }, [afterRegistration, docs, onFinish]);

  function refresh() {
    setDocs(null);
    setSubmitError(null);
    setSelected([]);
    setRetry((attempt) => attempt + 1);
  }

  async function linkSelected() {
    if (!selected.length || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const response = await fetch(`${base}/knowledge-links`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ docIds: selected }),
      });
      if (response.status === 409) {
        setSubmitError("The matching notes changed. Refresh the list and select the remaining notes.");
        return;
      }
      if (!response.ok) throw new Error("Knowledge linking failed");
      const { linked }: { linked: number } = await response.json();
      if (linked !== selected.length) {
        setSubmitError("Only some of the selected notes were linked. Refresh the list to see the remaining notes.");
        return;
      }
      onFinish();
    } catch {
      setSubmitError("Could not link selected notes. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const button: React.CSSProperties = {
    padding: "7px 11px",
    border: `1px solid ${theme.edge}`,
    borderRadius: 6,
    background: theme.surface,
    color: theme.text,
  };

  return (
    <section aria-labelledby="project-knowledge-heading" style={{ padding: "18px 20px 26px", maxWidth: 620 }}>
      <h2 id="project-knowledge-heading" style={{ margin: "0 0 9px", fontSize: 17 }}>
        Link knowledge to {projectName}
      </h2>
      <p style={{ fontSize: 13, color: theme.dim, lineHeight: 1.5 }}>
        Select existing notes from this project's repositories. Links help Standup rank notes in search and keep their current visibility.
      </p>
      {loadError ? (
        <>
          <div role="alert" style={{ color: theme.waiting }}>Could not check for existing knowledge.</div>
          <button type="button" onClick={refresh} style={button}>Retry</button>
        </>
      ) : docs === null ? (
        <div role="status" style={{ color: theme.faint }}>Checking for existing knowledge…</div>
      ) : docs.length === 0 ? (
        <div role="status" style={{ color: theme.faint }}>No unlinked notes from these repositories.</div>
      ) : (
        <fieldset disabled={submitting} style={{ border: 0, margin: "14px 0", padding: 0, display: "grid", gap: 8 }}>
          <legend style={{ fontSize: 12, color: theme.dim }}>Matching notes</legend>
          {docs.length > MAX_SELECTED_NOTES && (
            <div style={{ fontSize: 12, color: theme.dim }}>Select up to {MAX_SELECTED_NOTES} notes at a time.</div>
          )}
          {docs.map((doc) => (
            <label key={doc.id} style={{ fontSize: 13, display: "flex", alignItems: "baseline", gap: 7 }}>
              <input
                type="checkbox"
                checked={selected.includes(doc.id)}
                disabled={!selected.includes(doc.id) && selected.length >= MAX_SELECTED_NOTES}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setSelected((ids) => checked ? [...ids, doc.id] : ids.filter((id) => id !== doc.id));
                }}
              />
              <span>{doc.title} <span style={{ fontSize: 11, color: theme.faint }}>({doc.slug})</span></span>
            </label>
          ))}
        </fieldset>
      )}
      {submitError && (
        <div style={{ display: "grid", justifyItems: "start", gap: 6 }}>
          <div role="alert" style={{ color: theme.waiting }}>{submitError}</div>
          <button type="button" disabled={submitting} onClick={refresh} style={button}>Refresh notes</button>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        {docs && docs.length > 0 && (
          <button type="button" disabled={!selected.length || submitting} onClick={() => void linkSelected()} style={button}>
            {submitting ? "Linking…" : "Link selected notes"}
          </button>
        )}
        <button type="button" disabled={submitting} onClick={onFinish} style={button}>
          {afterRegistration ? "Continue to project" : "Back to project"}
        </button>
      </div>
    </section>
  );
}
