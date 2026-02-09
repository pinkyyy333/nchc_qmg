export async function fetchMolecules({ limit = 50, status = "" } = {}) {
  const q = new URLSearchParams();
  q.set("limit", String(limit));
  if (status) q.set("status", status);

  const r = await fetch(`/api/molecules?${q.toString()}`);
  if (!r.ok) throw new Error("Failed to fetch molecules");
  return r.json();
}

export async function fetchMoleculeUpdates({ after_id = 0, limit = 50 } = {}) {
  const q = new URLSearchParams();
  q.set("after_id", String(after_id));
  q.set("limit", String(limit));

  const r = await fetch(`/api/molecules/updates?${q.toString()}`);
  if (!r.ok) throw new Error("Failed to fetch molecule updates");
  return r.json();
}
