/** Normalize Git remote addresses to a protocol- and credential-free repository key. */
export function repositoryKey(remote: unknown): string | undefined {
  if (typeof remote !== "string") return undefined;
  let host: string;
  let path: string;
  const address = remote.trim();
  if (/^(https?|ssh|git):\/\//i.test(address)) {
    try {
      const url = new URL(address);
      host = url.protocol === "ssh:" && url.port === "22" ? url.hostname : url.host;
      path = url.pathname.slice(1);
    } catch {
      return undefined;
    }
  } else {
    const match = /^([\w.-]+(?::\d+)?)\/([^?#]+)$/.exec(address) ??
      /^(?:[\w.-]+@)?([\w.-]+):([^?#]+)$/.exec(address);
    if (!match) return undefined;
    [, host, path] = match;
  }
  path = path.replace(/\/+$/, "").replace(/\.git$/, "");
  if (!host || !/^[a-z0-9][a-z0-9.:-]*$/i.test(host) ||
      !/^[\w.-]+(?:\/[\w.-]+)*$/.test(path) ||
      path.split("/").some((segment) => segment === "." || segment === "..")) {
    return undefined;
  }
  host = host.toLowerCase();
  if (host === "github.com") path = path.toLowerCase();
  return `${host}/${path}`;
}

/** File metadata is optional. Ignore malformed items without changing the document's audience. */
export function readProjectLinks(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && item.length > 0 && item === item.trim() && item !== "." &&
    item !== ".." && !/[/\\\0]/.test(item)
  ))];
}

export function decodeProjectLinks(value: string | null | undefined): string[] | undefined {
  try {
    return value ? readProjectLinks(JSON.parse(value)) : undefined;
  } catch {
    return undefined;
  }
}
