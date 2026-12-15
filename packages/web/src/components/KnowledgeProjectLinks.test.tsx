import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { createElement } from "react";
import type { Root } from "react-dom/client";
import { GlobalWindow } from "happy-dom";

const testWindow = new GlobalWindow({ url: "http://localhost/" });
const globals = [
  "window", "document", "navigator", "Node", "HTMLElement", "Element", "Text",
  "Event", "KeyboardEvent", "MutationObserver", "IS_REACT_ACT_ENVIRONMENT",
] as const;
const originalGlobals = new Map<string, unknown>();
const environment = globalThis as Record<string, unknown>;
const originalFetch = globalThis.fetch;
let act: (fn: () => unknown) => Promise<void>;
let createRoot: (element: Element) => Root;
let KnowledgeProjectLinks: typeof import("./KnowledgeProjectLinks").KnowledgeProjectLinks;
let ProjectKnowledgeOffer: typeof import("./ProjectKnowledgeOffer").ProjectKnowledgeOffer;
let KnowledgeView: typeof import("./KnowledgeView").KnowledgeView;
let MemoryRouter: typeof import("react-router-dom").MemoryRouter;
let container: HTMLElement;
let root: Root;

beforeAll(async () => {
  for (const name of globals) {
    originalGlobals.set(name, environment[name]);
    environment[name] = name === "IS_REACT_ACT_ENVIRONMENT" ? true : (testWindow as unknown as Record<string, unknown>)[name];
  }
  ({ act } = await import("react") as unknown as { act: typeof act });
  ({ createRoot } = await import("react-dom/client"));
  ({ KnowledgeProjectLinks } = await import("./KnowledgeProjectLinks"));
  ({ ProjectKnowledgeOffer } = await import("./ProjectKnowledgeOffer"));
  ({ KnowledgeView } = await import("./KnowledgeView"));
  ({ MemoryRouter } = await import("react-router-dom"));
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  globalThis.fetch = originalFetch;
});

afterAll(async () => {
  for (const [name, value] of originalGlobals) environment[name] = value;
  await testWindow.happyDOM.close();
});

function button(title: string): HTMLButtonElement {
  const match = [...container.querySelectorAll("button")].find((element) => element.textContent === title);
  if (!match) throw new Error(`Could not find button "${title}"`);
  return match;
}

function checkbox(index: number): HTMLInputElement {
  return container.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[index]!;
}

test("registration links only the explicitly selected notes", async () => {
  const requests: { path: string; method: string; body?: unknown }[] = [];
  const docs = [
    { id: "note-a", title: "First note", slug: "first" },
    { id: "note-b", title: "Second note", slug: "second" },
  ];
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    requests.push({
      path,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    return Response.json(init?.method === "POST" ? { linked: 1 } : { docs });
  }) as typeof fetch;

  let completed = 0;
  await act(async () => root.render(createElement(ProjectKnowledgeOffer, {
    projectId: "example",
    projectName: "Example",
    afterRegistration: true,
    onFinish: () => { completed++; },
  })));

  expect(checkbox(0).checked).toBe(false);
  expect(checkbox(1).checked).toBe(false);
  expect(button("Link selected notes").disabled).toBe(true);
  await act(async () => checkbox(1).click());
  await act(async () => button("Link selected notes").click());
  expect(completed).toBe(1);
  expect(requests).toEqual([
    { path: "/api/projects/example/knowledge-link-candidates", method: "GET", body: undefined },
    { path: "/api/projects/example/knowledge-links", method: "POST", body: { docIds: ["note-b"] } },
  ]);
});

test("skip leaves each note unlinked and an empty registration continues automatically", async () => {
  let docs = [{ id: "note-a", title: "A note", slug: "first" }];
  globalThis.fetch = (async (_path: string, init?: RequestInit) => {
    expect(init?.method).toBeUndefined();
    return Response.json({ docs });
  }) as typeof fetch;

  let completed = 0;
  const onFinish = () => { completed++; };
  await act(async () => root.render(createElement(ProjectKnowledgeOffer, {
    key: "first", projectId: "first", projectName: "First", afterRegistration: true, onFinish,
  })));
  await act(async () => button("Continue to project").click());
  expect(completed).toBe(1);

  docs = [];
  await act(async () => root.render(createElement(ProjectKnowledgeOffer, {
    key: "empty", projectId: "empty", projectName: "Empty", afterRegistration: true, onFinish,
  })));
  expect(completed).toBe(2);
});

test("failed lookup offers retry without recreating the project", async () => {
  let requests = 0;
  globalThis.fetch = (async (_path: string) => ++requests === 1
    ? new Response(null, { status: 503 })
    : Response.json({ docs: [{ id: "one", title: "A recovered note", slug: "one" }] })) as typeof fetch;

  await act(async () => root.render(createElement(ProjectKnowledgeOffer, {
    projectId: "example", projectName: "Example", afterRegistration: true, onFinish: () => {},
  })));
  expect(container.querySelector('[role="alert"]')?.textContent).toContain("Could not check");
  await act(async () => button("Retry").click());
  expect(container.textContent).toContain("A recovered note");
  expect(requests).toBe(2);
});

test("the detail displays provenance and updates project links independently", async () => {
  const requests: { path: string; body: unknown }[] = [];
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    expect(init?.method).toBe("PUT");
    const body = JSON.parse(String(init?.body));
    requests.push({ path, body });
    return Response.json(body);
  }) as typeof fetch;

  await act(async () => root.render(createElement(KnowledgeProjectLinks, {
    projectId: "scratch",
    slug: "replica-failover",
    metadata: {
      projectLinks: ["previous"],
      sourceRepo: "github.com/example/platform",
      generatedFromSha: "a117115112341234",
    },
    projects: [{ id: "previous", name: "Previous" }, { id: "platform", name: "Platform" }],
  })));

  expect(container.textContent).toContain("github.com/example/platform");
  expect(container.textContent).toContain("a11711511234");
  await act(async () => button("Edit project links").click());
  expect(checkbox(0).checked).toBe(true);
  expect(checkbox(1).checked).toBe(false);
  await act(async () => checkbox(1).click());
  await act(async () => button("Save links").click());
  expect(container.textContent).toContain("Previous, Platform");

  await act(async () => button("Edit project links").click());
  await act(async () => checkbox(0).click());
  await act(async () => checkbox(1).click());
  await act(async () => button("Save links").click());
  expect(container.textContent).toContain("Project links None");
  expect(requests).toEqual([
    { path: "/api/projects/scratch/knowledge/replica-failover/project-links", body: { projectLinks: ["previous", "platform"] } },
    { path: "/api/projects/scratch/knowledge/replica-failover/project-links", body: { projectLinks: [] } },
  ]);
});

test("project search opens the canonical note when a linked note shares a local slug", async () => {
  const readPaths: string[] = [];
  globalThis.fetch = (async (path: string, init?: RequestInit) => {
    readPaths.push(path);
    switch (path) {
      case "/api/projects/example/knowledge":
        return Response.json([{ slug: "failover", title: "Local note", body: "Different content", tags: [], updatedAt: "2026-01-01" }]);
      case "/api/projects/example/knowledge/drafts":
        return Response.json([]);
      case "/api/knowledge/search":
        expect(JSON.parse(String(init?.body))).toMatchObject({ corpus: "all", project: "example", query: "failover" });
        return Response.json({
          results: [{
            id: "portable-note", slug: "failover", title: "Linked note", excerpt: "Different repository",
            projectId: "scratch", score: 1, source: "text",
          }],
        });
      case "/api/projects/scratch/knowledge/failover":
        return Response.json({ title: "Linked note", body: "Canonical body", projectLinks: ["example"] });
      default:
        return new Response(null, { status: 404 });
    }
  }) as typeof fetch;

  await act(async () => root.render(createElement(MemoryRouter, { initialEntries: ["/knowledge?project=example&tab=browse"] },
    createElement(KnowledgeView, { projects: [
      { id: "example", name: "Example", repos: [], branch: "main", knowledgeDocs: 1, pendingDrafts: 0 },
    ] }),
  )));
  const all = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((el) =>
    el.parentElement?.textContent?.includes("prioritize links"),
  )!;
  await act(async () => all.click());
  const input = container.querySelector<HTMLInputElement>('input[placeholder^="Search knowledge across projects"]')!;
  await act(async () => {
    const nativeSetValue = Object.getOwnPropertyDescriptor(testWindow.HTMLInputElement.prototype, "value")?.set;
    nativeSetValue!.call(input, "failover");
    input.dispatchEvent(new testWindow.Event("input", { bubbles: true }) as unknown as Event);
  });
  await act(async () => {
    input.dispatchEvent(new testWindow.KeyboardEvent("keydown", { key: "Enter", bubbles: true }) as unknown as Event);
  });
  const card = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find((item) => item.textContent?.includes("Linked note"));
  expect(card).toBeDefined();
  await act(async () => card!.click());
  expect(readPaths).toContain("/api/projects/scratch/knowledge/failover");
  expect(container.textContent).toContain("Canonical body");
  expect(container.textContent).toContain("Project links Example");
  await act(async () => button("← All results").click());
  expect(card?.closest("[hidden]")).toBe(null);
});
