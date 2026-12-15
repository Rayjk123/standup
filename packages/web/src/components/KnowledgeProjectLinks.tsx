import { useState } from "react";
import type { Project } from "@standup/shared";
import { docDetailUrl } from "../lib/knowledgeInspect";
import { theme } from "./theme";

interface LinkMetadata {
  projectLinks?: string[];
  sourceRepo?: string;
  generatedFromSha?: string;
}

export function KnowledgeProjectLinks({
  projectId,
  slug,
  metadata,
  projects,
  onSaved,
}: {
  projectId: string;
  slug: string;
  metadata: LinkMetadata;
  projects: Pick<Project, "id" | "name">[];
  onSaved?: (links: string[]) => void;
}) {
  const [links, setLinks] = useState(metadata.projectLinks ?? []);
  const [selected, setSelected] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    if (!selected || busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(`${docDetailUrl(projectId, slug)}/project-links`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectLinks: selected }),
      });
      if (!response.ok) throw new Error("Could not save project links");
      const data: LinkMetadata = await response.json();
      const savedLinks = data.projectLinks ?? selected;
      setLinks(savedLinks);
      setSelected(null);
      setSaved(true);
      onSaved?.(savedLinks);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const options = new Map([
    ...links.map((id) => [id, id] as const),
    ...projects.map(({ id, name }) => [id, name] as const),
  ]);
  const button: React.CSSProperties = {
    padding: "5px 8px",
    border: `1px solid ${theme.edge}`,
    borderRadius: 6,
    background: theme.surface,
    color: theme.text,
  };

  return (
    <div style={{ fontSize: 12, color: theme.dim, display: "grid", gap: 6 }}>
      {metadata.sourceRepo && (
        <div>
          Source repository <span style={{ fontFamily: theme.mono, overflowWrap: "anywhere" }}>{metadata.sourceRepo}</span>
          {metadata.generatedFromSha && (
            <> at <code title={metadata.generatedFromSha}>{metadata.generatedFromSha.slice(0, 12)}</code></>
          )}
        </div>
      )}
      <div>
        <span style={{ fontWeight: 600 }}>Project links</span>{" "}
        {links.length ? links.map((id) => options.get(id) ?? id).join(", ") : "None"}
      </div>
      {selected ? (
        <>
          <div>Links help Standup rank this note in search. Its visibility follows its scope.</div>
          <fieldset disabled={busy} style={{ border: 0, margin: 0, padding: 0, display: "grid", gap: 5 }}>
            <legend>Linked projects</legend>
            {[...options].map(([id, name]) => (
              <label key={id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={selected.includes(id)}
                  onChange={(e) => {
                    const checked = e.currentTarget.checked;
                    setSelected((ids) => !ids ? null : checked ? [...ids, id] : ids.filter((link) => link !== id));
                  }}
                />
                {name}
              </label>
            ))}
          </fieldset>
          {error && <div role="alert" style={{ color: theme.waiting }}>Could not save project links.</div>}
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" disabled={busy} onClick={() => void save()} style={button}>
              {busy ? "Saving links…" : "Save links"}
            </button>
            <button type="button" disabled={busy} onClick={() => setSelected(null)} style={button}>Cancel link edits</button>
          </div>
        </>
      ) : (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {options.size > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelected(links);
                setError(false);
                setSaved(false);
              }}
              style={button}
            >
              Edit project links
            </button>
          )}
          {saved && <span role="status">Project links saved.</span>}
        </div>
      )}
    </div>
  );
}
