import { useEffect, useState } from "preact/hooks";

// Same shape as core review/queue.ts (Task 6); switch to the core import after merge.
export type ReviewFilter = { kind: "all" } | { kind: "set"; setId: string } | { kind: "tag"; tag: string };

export type Route =
  | { page: "review"; filter: ReviewFilter }
  | { page: "cards" }
  | { page: "card"; id: string }
  | { page: "add" }
  | { page: "sets" }
  | { page: "settings" };

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#\/?/, "");
  const [pathPart = "", query = ""] = raw.split("?", 2);
  const parts = pathPart.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  switch (parts[0]) {
    case "cards": {
      const id = parts[1];
      return id ? { page: "card", id: safeDecode(id) } : { page: "cards" };
    }
    case "add":
      return { page: "add" };
    case "sets":
      return { page: "sets" };
    case "settings":
      return { page: "settings" };
    default: {
      const setId = params.get("set");
      const tag = params.get("tag");
      if (setId) return { page: "review", filter: { kind: "set", setId } };
      if (tag) return { page: "review", filter: { kind: "tag", tag } };
      return { page: "review", filter: { kind: "all" } };
    }
  }
}

export function href(route: Route): string {
  switch (route.page) {
    case "review":
      if (route.filter.kind === "set") return `#/review?set=${encodeURIComponent(route.filter.setId)}`;
      if (route.filter.kind === "tag") return `#/review?tag=${encodeURIComponent(route.filter.tag)}`;
      return "#/review";
    case "cards":
      return "#/cards";
    case "card":
      return `#/cards/${encodeURIComponent(route.id)}`;
    case "add":
      return "#/add";
    case "sets":
      return "#/sets";
    case "settings":
      return "#/settings";
  }
}

export function useRoute(): Route {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return parseHash(hash);
}
