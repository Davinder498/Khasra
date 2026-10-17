export function fail(status: number, error: string) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function query(request: Request, allowed: string[], required: string[] = []) {
  const params = new URL(request.url).searchParams;
  const keys = [...params.keys()];
  if (new Set(keys).size !== keys.length || keys.some(key => !allowed.includes(key)) ||
      required.some(key => !params.has(key))) throw new Error('Invalid query parameters.');
  return params;
}

export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function villageId(value: string | null) {
  if (!value || !uuidPattern.test(value)) throw new Error('A valid village UUID is required.');
  return value.toLowerCase();
}
