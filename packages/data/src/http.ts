/** Minimal fetch wrapper: retries on 429/5xx with exponential backoff, throws with context otherwise. */
export type Fetch = typeof fetch;

export async function getText(url: string, init: RequestInit = {}, fetchImpl: Fetch = fetch, retries = 3): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetchImpl(url, init);
      if (res.ok) return await res.text();
      if (res.status !== 429 && res.status < 500) {
        throw new Error(`HTTP ${res.status} for ${redact(url)}: ${(await res.text()).slice(0, 200)}`);
      }
      lastErr = new Error(`HTTP ${res.status} for ${redact(url)}`);
    } catch (e) {
      lastErr = e;
      if (e instanceof Error && e.message.startsWith("HTTP 4")) throw e;
    }
    if (attempt < retries) await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
  }
  throw lastErr;
}

export async function getJson<T = unknown>(url: string, init: RequestInit = {}, fetchImpl: Fetch = fetch): Promise<T> {
  return JSON.parse(await getText(url, init, fetchImpl)) as T;
}

/** Strip API keys from URLs before they reach logs or error messages. */
export const redact = (url: string): string => url.replace(/(api_key|apikey|token)=[^&]+/gi, "$1=REDACTED");
