import type {
  DocumentDetail,
  DocumentSummary,
  FormDefinition,
  FormDetail,
  FormSection,
  FormSummary,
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: init?.body instanceof FormData ? init.headers : { "Content-Type": "application/json", ...init?.headers },
    });
  } catch {
    throw new ApiError(0, "Can't reach the server", "Check that the API is running and try again.");
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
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
  documentFileUrl: (id: string, download = false) =>
    `${API_URL}/api/documents/${id}/file${download ? "?download=true" : ""}`,
  deleteDocument: (id: string) => request<void>(`/api/documents/${id}`, { method: "DELETE" }),
  analyzeDocument: (id: string) => request<FormDetail>(`/api/documents/${id}/analyze`, { method: "POST" }),

  // Upload uses XMLHttpRequest instead of fetch because fetch can't report upload progress.
  uploadDocument: (file: File, onProgress?: (percent: number) => void) =>
    new Promise<DocumentDetail>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const data = new FormData();
      data.append("file", file);
      xhr.open("POST", `${API_URL}/api/documents`);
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
    }),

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
  submitForm: (id: string, data: SubmissionData) =>
    request<{ id: string }>(`/api/forms/${id}/submissions`, { method: "POST", body: JSON.stringify(data) }),
};
