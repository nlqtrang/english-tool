import { z } from "zod";
import { NETWORK_TIMEOUT_MS, isAbortError } from "../net";
import { compareStrings } from "./canonical";

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";

export interface DriveFileRef {
  id: string;
  version: number;
}

export interface DriveClient {
  /** The file with this name in `appDataFolder` (smallest id if several), or null. */
  find(name: string): Promise<DriveFileRef | null>;
  /** Parsed JSON content; `undefined` when the body is not valid JSON. Throws DriveError("not-found") on 404. */
  download(id: string): Promise<unknown>;
  create(name: string, body: string): Promise<DriveFileRef>;
  update(id: string, body: string): Promise<DriveFileRef>;
}

export type DriveErrorKind = "not-found" | "unauthorized" | "offline" | "http";

/** Messages carry the endpoint name and HTTP status only — never headers, tokens or bodies. */
export class DriveError extends Error {
  readonly kind: DriveErrorKind;
  constructor(kind: DriveErrorKind, message: string) {
    super(message);
    this.name = "DriveError";
    this.kind = kind;
  }
}

export function isDriveError(e: unknown): e is DriveError {
  return e instanceof DriveError;
}

// Drive returns `version` as a decimal string (int64).
const VersionSchema = z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]).transform(Number);
const FileRefSchema = z.object({ id: z.string().min(1), version: VersionSchema });
const FileListSchema = z.object({ files: z.array(FileRefSchema) });

/** Drive query string literal: backslashes and single quotes are escaped. */
function queryLiteral(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
}

interface RequestSpec {
  endpoint: "find" | "download" | "create" | "update";
  method: "GET" | "POST" | "PATCH";
  url: string;
  contentType?: string;
  body?: string;
}

export function createDriveClient(
  fetchFn: typeof fetch,
  getAccessToken: (forceRefresh?: boolean) => Promise<string>,
): DriveClient {
  async function attempt(spec: RequestSpec, token: string): Promise<Response> {
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (spec.contentType) headers["Content-Type"] = spec.contentType;
    try {
      // The timeout also covers reading the body (readText).
      return await fetchFn(spec.url, {
        method: spec.method,
        headers,
        body: spec.body,
        signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
      });
    } catch (e) {
      if (e instanceof TypeError || isAbortError(e)) throw new DriveError("offline", `Drive ${spec.endpoint}: network error`);
      throw e;
    }
  }

  /** Sends once; on 401 refreshes the token and retries once. Returns only 2xx responses. */
  async function send(spec: RequestSpec): Promise<Response> {
    let res = await attempt(spec, await getAccessToken());
    if (res.status === 401) {
      res = await attempt(spec, await getAccessToken(true));
      if (res.status === 401) throw new DriveError("unauthorized", `Drive ${spec.endpoint}: 401`);
    }
    if (res.status === 404) throw new DriveError("not-found", `Drive ${spec.endpoint}: 404`);
    if (!res.ok) throw new DriveError("http", `Drive ${spec.endpoint}: ${res.status}`);
    return res;
  }

  async function readText(res: Response, endpoint: RequestSpec["endpoint"]): Promise<string> {
    try {
      return await res.text();
    } catch (e) {
      if (e instanceof TypeError || isAbortError(e)) throw new DriveError("offline", `Drive ${endpoint}: network error`);
      throw e;
    }
  }

  async function readJson(res: Response, endpoint: RequestSpec["endpoint"]): Promise<unknown> {
    const text = await readText(res, endpoint);
    try {
      return JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  async function readRef(res: Response, endpoint: "create" | "update"): Promise<DriveFileRef> {
    const parsed = FileRefSchema.safeParse(await readJson(res, endpoint));
    if (!parsed.success) throw new DriveError("http", `Drive ${endpoint}: unexpected response`);
    return parsed.data;
  }

  return {
    async find(name) {
      const params = new URLSearchParams({
        spaces: "appDataFolder",
        q: `name=${queryLiteral(name)}`,
        fields: "files(id,version)",
      });
      const res = await send({ endpoint: "find", method: "GET", url: `${FILES_URL}?${params.toString()}` });
      const parsed = FileListSchema.safeParse(await readJson(res, "find"));
      if (!parsed.success) throw new DriveError("http", "Drive find: unexpected response");
      // Several files can exist if two devices created one at the same time; every device
      // picks the same one.
      const [first] = [...parsed.data.files].sort((a, b) => compareStrings(a.id, b.id));
      return first ?? null;
    },

    async download(id) {
      const res = await send({
        endpoint: "download",
        method: "GET",
        url: `${FILES_URL}/${encodeURIComponent(id)}?alt=media`,
      });
      return readJson(res, "download");
    },

    async create(name, body) {
      let boundary = `english-tool-${crypto.randomUUID()}`;
      while (body.includes(boundary)) boundary = `english-tool-${crypto.randomUUID()}`;
      const metadata = JSON.stringify({ name, parents: ["appDataFolder"] });
      const multipart =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${body}\r\n` +
        `--${boundary}--`;
      const res = await send({
        endpoint: "create",
        method: "POST",
        url: `${UPLOAD_URL}?uploadType=multipart&fields=id,version`,
        contentType: `multipart/related; boundary=${boundary}`,
        body: multipart,
      });
      return readRef(res, "create");
    },

    async update(id, body) {
      const res = await send({
        endpoint: "update",
        method: "PATCH",
        url: `${UPLOAD_URL}/${encodeURIComponent(id)}?uploadType=media&fields=id,version`,
        contentType: "application/json; charset=UTF-8",
        body,
      });
      return readRef(res, "update");
    },
  };
}
