import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { KnowledgeLoader } from "./loader.js";
import { repositoryKey } from "./project-links.js";
import { searchKnowledge } from "./search.js";
import { KnowledgeStore } from "./store.js";
import type { KnowledgeDoc } from "./types.js";
import { acceptDraftFile, readKnowledgeFile, updateDocFrontmatter, writeDraftFile } from "./writer.js";

const now = new Date("2026-08-16T00:00:00Z");

function doc(id: string, projectId: string, options: Partial<KnowledgeDoc> = {}): KnowledgeDoc {
  return {
    id,
    slug: id,
    projectId,
    title: "Replica failover",
    body: "An abrupt replica restart can trigger a stale connection reset.",
    filePath: `/fixtures/${projectId}/${id}.md`,
    updatedAt: now,
    ...options,
  };
}

test("repository keys group Git transports without retaining credentials", () => {
  const expected = "github.com/team/repo";
  expect(repositoryKey("https://auth:test@example.invalid@github.com/Team/Repo.git?token=test#branch")).toBe(expected);
  expect(repositoryKey("git@github.com:Team/Repo.git")).toBe(expected);
  expect(repositoryKey("ssh://git@github.com:22/Team/Repo.git")).toBe(expected);
  expect(repositoryKey(repositoryKey("ssh://git@git.example:2222/Org/Repo.git"))).toBe("git.example:2222/Org/Repo");
  expect(repositoryKey("file:///Users/example/repo")).toBeUndefined();
  expect(repositoryKey("https://git.example/%40hidden/Repo.git")).toBeUndefined();
});

test("a draft preserves its links and provenance through review and reindexing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "standup-project-links-"));
  try {
    const db = new Database(":memory:");
    try {
      const loader = new KnowledgeLoader(dir);
      const store = new KnowledgeStore(db);
      await writeDraftFile(dir, "scratch", {
        slug: "replica-failover",
        title: "Replica failover",
        body: "A restart can reset an upstream connection.",
        scope: "user",
        ownerUser: "alice",
        generatedFromSha: "a".repeat(40),
        sourceRepo: "git@github.com:Team/Repo.git",
        projectLinks: ["alpha", "beta", "alpha"],
      });
      const [draft] = await loader.loadDrafts("scratch");
      store.upsertDraft(draft);
      expect(store.getDraft("scratch", draft.slug)).toMatchObject({
        scope: "user",
        ownerUser: "alice",
        generatedFromSha: "a".repeat(40),
        sourceRepo: "github.com/team/repo",
        projectLinks: ["alpha", "beta"],
      });
      expect(await acceptDraftFile(dir, "scratch", draft.slug)).toBe(true);
      expect(await updateDocFrontmatter(dir, "scratch", draft.slug, { project_links: [] })).toBe(true);
      const [accepted] = await loader.loadProject("scratch");
      store.upsertDoc(accepted);
      expect(await readKnowledgeFile(dir, "scratch", draft.slug)).toMatchObject({
        projectLinks: [],
        sourceRepo: "github.com/team/repo",
      });
      expect(store.getDocsBySourceRepo("https://github.com/team/repo")).toEqual([
        expect.objectContaining({ scope: "user", ownerUser: "alice", projectLinks: [] }),
      ]);
      expect(store.getDocsBySourceRepo("https://github.com/team/other")).toEqual([]);
    } finally {
      db.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("legacy rows and drafts retain scope when the index adds the optional columns", () => {
  const db = new Database(":memory:");
  try {
    const initial = new KnowledgeStore(db);
    initial.upsertDoc(doc("legacy", "alpha", { originClass: "owner" }));
    initial.upsertDraft({
      ...doc("legacy-draft", "alpha", { scope: "user", ownerUser: "alice" }),
      verdict: "unverified",
      disputes: [],
    });
    db.exec("DROP INDEX idx_knowledge_source_repo");
    for (const table of ["knowledge", "knowledge_drafts"]) {
      db.exec(`ALTER TABLE ${table} DROP COLUMN project_links_json`);
      db.exec(`ALTER TABLE ${table} DROP COLUMN source_repo`);
    }
    const reopened = new KnowledgeStore(db);
    expect(reopened.getDoc("alpha", "legacy")).toMatchObject({
      id: "legacy",
      title: "Replica failover",
      originClass: "owner",
      scope: "project",
      projectLinks: undefined,
      sourceRepo: undefined,
    });
    expect(reopened.getDocsBySourceRepo("github.com/team/repo")).toEqual([]);
    expect(reopened.getDraft("alpha", "legacy-draft")).toMatchObject({
      scope: "user",
      ownerUser: "alice",
      projectLinks: undefined,
      sourceRepo: undefined,
    });
  } finally {
    db.close();
  }
});

test("eligible project links affect rank without widening the audience", async () => {
  const db = new Database(":memory:");
  try {
    const store = new KnowledgeStore(db);
    store.upsertDoc(doc("unlinked", "global", { scope: "global", originClass: "owner" }));
    store.upsertDoc(doc("linked", "global", { scope: "global", originClass: "owner", projectLinks: ["alpha", "beta"] }));
    store.upsertDoc(doc("private", "scratch", { scope: "user", ownerUser: "alice", projectLinks: ["alpha", "beta"] }));
    store.upsertDoc(doc("another-project", "gamma", { scope: "project", projectLinks: ["alpha", "beta"] }));
    for (const projectId of ["alpha", "beta"]) {
      const results = await searchKnowledge(db, projectId, "replica restart", null, {
        audience: { projectId, user: "bob" },
        rankWeights: { local: 0.15, rrf: 0, title: 0 },
      });
      expect(results.map((row) => row.slug)).toEqual(["linked", "unlinked"]);
      expect(results[0].projectLinks).toEqual(["alpha", "beta"]);
    }
    const own = await searchKnowledge(db, "alpha", "replica restart", null, {
      audience: { projectId: "alpha", user: "alice" },
    });
    expect(own.map((row) => row.slug)).toContain("private");
    expect(own.map((row) => row.slug)).not.toContain("another-project");
  } finally {
    db.close();
  }
});
