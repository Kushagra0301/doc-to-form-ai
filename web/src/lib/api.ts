import type {
  AuditEvent,
  DocumentDetail,
  FormAccess,
  DocumentSummary,
  FormDefinition,
  FormDetail,
  FormSection,
  FormSummary,
  Submission,
  SubmissionData,
  ValidationIssue,
} from "./form-schema";

// Every call to the .NET API goes through here.
// NEXT_PUBLIC_API_URL is set in web/.env.local (local) and in Vercel's settings (production).
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/$/, "");

// The API returns errors as ProblemDetails: { title, detail, status, errors? }.
export class ApiError extends Error {
  constructor(
    public status: number,
    public title: string,
    public detail?: string,
    public errors?: Record<string, string[]>,
  ) {
    super(detail ?? title);
  }
}

// ---------- Who is calling ----------
// The API wants "Authorization: Bearer <token>". The token comes from this site's /api/token, which
// checks the Neon sign-in session and signs a 5-minute token. It is kept in memory (never in storage)
// and fetched again shortly before it runs out. Someone filling in a public form has no token, and
// the call goes without one.
let cached: { token: string; until: number } | null = null;
let pending: Promise<string | null> | null = null;

export function forgetToken() {
  cached = null;
}

async function getToken(): Promise<string | null> {
  if (typeof window === "undefined") return null;
  if (cached && cached.until > Date.now()) return cached.token;
  pending ??= fetch("/api/token", { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) return null;
      const body = (await res.json()) as { token: string; expiresIn: number };
      cached = { token: body.token, until: Date.now() + (body.expiresIn - 30) * 1000 };
      return body.token;
    })
    .catch(() => null)
    .finally(() => (pending = null));
  return pending;
}

async function authHeader(): Promise<Record<string, string>> {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// The workspace pages need a session (proxy.ts sends people to sign in). If one runs out while a page
// is open, the API answers 401: go and sign in again, then come back.
function signInAgain() {
  if (typeof window === "undefined") return;
  const here = window.location.pathname + window.location.search;
  if (/^\/forms\/(?!new\/?$)[^/]+\/?$/.test(window.location.pathname)) return; // the fill page shows its own message
  // A full page load on purpose: it drops every cached query and token from the old session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/auth/sign-in?next=${encodeURIComponent(here)}`);
}

async function request<T>(path: string, init?: RequestInit, retried = false): Promise<T> {
  let res: Response;
  try {
    const auth = await authHeader();
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers:
        init?.body instanceof FormData
          ? { ...auth, ...init.headers }
          : { "Content-Type": "application/json", ...auth, ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "Can't reach the server", "Check that the API is running and try again.");
  }

  if (res.status === 401 && !retried && cached) {
    // The token may have just run out: get a fresh one and try once more.
    forgetToken();
    return request<T>(path, init, true);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    if (res.status === 401 && retried) signInAgain();
    throw new ApiError(
      res.status,
      body?.title ?? `Request failed (${res.status})`,
      body?.detail,
      body?.errors,
    );
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  // Documents
  listDocuments: () => request<DocumentSummary[]>("/api/documents"),
  getDocument: (id: string) => request<DocumentDetail>(`/api/documents/${id}`),
  // A signed link to the original file, good for 10 minutes. The preview <iframe> and plain links
  // can't send the Authorization header, so the link carries its own permission.
  documentFileLink: async (id: string, download = false) =>
    API_URL + (await request<{ url: string }>(`/api/documents/${id}/file-link${download ? "?download=true" : ""}`)).url,
  deleteDocument: (id: string) => request<void>(`/api/documents/${id}`, { method: "DELETE" }),
  analyzeDocument: (id: string) => request<FormDetail>(`/api/documents/${id}/analyze`, { method: "POST" }),

  // Upload uses XMLHttpRequest instead of fetch because fetch can't report upload progress.
  uploadDocument: async (file: File, onProgress?: (percent: number) => void) => {
    const auth = await authHeader();
    return new Promise<DocumentDetail>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const data = new FormData();
      data.append("file", file);
      xhr.open("POST", `${API_URL}/api/documents`);
      for (const [k, v] of Object.entries(auth)) xhr.setRequestHeader(k, v);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress?.(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        const body = (() => {
          try {
            return JSON.parse(xhr.responseText);
          } catch {
            return null;
          }
        })();
        if (xhr.status >= 200 && xhr.status < 300) resolve(body as DocumentDetail);
        else reject(new ApiError(xhr.status, body?.title ?? "Upload failed", body?.detail));
      };
      xhr.onerror = () => reject(new ApiError(0, "Can't reach the server", "Check that the API is running and try again."));
      xhr.send(data);
    });
  },

  // Forms
  listForms: () => request<FormSummary[]>("/api/forms"),
  getForm: (id: string) => request<FormDetail>(`/api/forms/${id}`),
  sampleForm: () => request<FormDefinition>("/api/forms/sample"),
  createForm: (definition: FormDefinition, documentId?: string | null) =>
    request<FormDetail>("/api/forms", { method: "POST", body: JSON.stringify({ definition, documentId }) }),
  saveForm: (id: string, definition: FormDefinition) =>
    request<FormDetail>(`/api/forms/${id}`, { method: "PUT", body: JSON.stringify({ definition }) }),
  validateForm: (definition: FormDefinition) =>
    request<ValidationIssue[]>("/api/forms/validate", { method: "POST", body: JSON.stringify({ definition }) }),
  regenerateSection: (id: string, sectionId: string, instruction?: string) =>
    request<FormSection>(`/api/forms/${id}/sections/${sectionId}/regenerate`, {
      method: "POST",
      body: JSON.stringify({ instruction: instruction || null }),
    }),
  publishForm: (id: string) => request<FormDetail>(`/api/forms/${id}/publish`, { method: "POST" }),
  deleteForm: (id: string) => request<void>(`/api/forms/${id}`, { method: "DELETE" }),
  submissions: (id: string) => request<Submission[]>(`/api/forms/${id}/submissions`),
  submitForm: (id: string, data: SubmissionData) =>
    request<{ id: string }>(`/api/forms/${id}/submissions`, { method: "POST", body: JSON.stringify(data) }),

  // Who can see, edit and fill in a form
  getAccess: (id: string) => request<FormAccess>(`/api/forms/${id}/access`),
  setFillAccess: (id: string, fillAccess: FormAccess["fillAccess"]) =>
    request<FormAccess>(`/api/forms/${id}/access`, { method: "PUT", body: JSON.stringify({ fillAccess }) }),
  share: (id: string, email: string, role: "editor" | "viewer") =>
    request<FormAccess>(`/api/forms/${id}/shares`, { method: "POST", body: JSON.stringify({ email, role }) }),
  unshare: (id: string, email: string) =>
    request<FormAccess>(`/api/forms/${id}/shares/${encodeURIComponent(email)}`, { method: "DELETE" }),
  activity: (id: string) => request<AuditEvent[]>(`/api/forms/${id}/activity`),
};
