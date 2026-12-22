export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const OFFLINE = "Tidak bisa terhubung ke server. Periksa internetmu, lalu coba lagi.";

/** Calls a JSON endpoint and turns every failure into a message that can be shown as is. */
export async function api<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string>; timeout?: number } = {}): Promise<T> {
  const form = init.body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(path, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: { ...(init.body !== undefined && !form ? { "Content-Type": "application/json" } : {}), ...init.headers },
      body: init.body === undefined ? undefined : form ? (init.body as FormData) : JSON.stringify(init.body),
      cache: "no-store",
      // Missing in older phone browsers; without it a request just waits longer.
      signal: "timeout" in AbortSignal ? AbortSignal.timeout(init.timeout ?? 15_000) : undefined,
    });
  } catch {
    throw new ApiError(OFFLINE, 0);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || data === null) throw new ApiError(data?.error ?? OFFLINE, response.status);
  return data;
}
