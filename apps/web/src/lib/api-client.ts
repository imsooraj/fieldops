export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";

type ApiErrorResponse = {
  message?: string;
  code?: string;
  errors?: Record<string, string[]>;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  errors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    code?: string,
    errors?: Record<string, string[]>
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

// Fired when an authenticated request finds that the session has ended.
export const SESSION_EXPIRED_EVENT = "fieldops:session-expired";

function requestHeaders(options: RequestInit): Headers {
  const headers = new Headers(options.headers);
  const organizationId = sessionStorage.getItem("fieldops_organization_id");

  if (organizationId) {
    headers.set("X-Organization-ID", organizationId);
  }

  if (
    options.body !== undefined &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  return headers;
}

async function send(endpoint: string, options: RequestInit): Promise<Response> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: requestHeaders(options),
  });

  if (response.ok) {
    return response;
  }

  const body = (await response.json().catch(() => ({}))) as ApiErrorResponse;
  // Show the first field problem, which is more useful than a generic message.
  const firstFieldError = body.errors && Object.entries(body.errors)[0];
  const message = firstFieldError?.[1]?.length
    ? `${body.message}: ${firstFieldError[0]} - ${firstFieldError[1][0]}`
    : body.message || `Request failed: ${response.status}`;

  if (response.status === 401 && !endpoint.startsWith("/api/v1/auth/")) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  throw new ApiError(message, response.status, body.code, body.errors);
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const response = await send(endpoint, options);

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

type Query = Record<string, string | number | boolean | undefined | null>;

export function withQuery(path: string, query: Query = {}): string {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }

  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

// Helpers for the standard { success, data } envelope.
async function data<T>(endpoint: string, options?: RequestInit): Promise<T> {
  return (await apiRequest<{ data: T }>(endpoint, options)).data;
}

const body = (value: unknown) => (value === undefined ? undefined : JSON.stringify(value));

export const api = {
  get: <T>(path: string, query?: Query) => data<T>(withQuery(`/api/v1${path}`, query)),
  post: <T>(path: string, value?: unknown, headers?: Record<string, string>) =>
    data<T>(`/api/v1${path}`, { method: "POST", body: body(value), headers }),
  put: <T>(path: string, value: unknown) =>
    data<T>(`/api/v1${path}`, { method: "PUT", body: body(value) }),
  patch: <T>(path: string, value?: unknown) =>
    data<T>(`/api/v1${path}`, { method: "PATCH", body: body(value) }),
  delete: <T>(path: string) => data<T>(`/api/v1${path}`, { method: "DELETE" }),
};

export async function fetchBlob(path: string): Promise<Blob> {
  return (await send(`/api/v1${path}`, {})).blob();
}

export async function downloadFile(path: string, fileName: string): Promise<void> {
  const url = URL.createObjectURL(await fetchBlob(path));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
