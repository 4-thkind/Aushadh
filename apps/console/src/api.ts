export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await r.json();
  if (!r.ok) throw new Error(result.error ?? 'The local service could not complete this request.');
  return result;
}
export function download(path: string) {
  const a = document.createElement('a');
  a.href = '/api' + path;
  a.download = '';
  a.click();
}
