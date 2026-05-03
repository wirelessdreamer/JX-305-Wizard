import type { AiSearchResponse, AuditionAsset, AuditionResponse, MidiStatus, Patch, PatchListResponse } from "../shared/types";

export async function fetchPatches(params: URLSearchParams): Promise<PatchListResponse> {
  return request(`/api/patches?${params.toString()}`);
}

export async function fetchMidiStatus(): Promise<MidiStatus> {
  return request("/api/midi/status");
}

export async function connectMidi(): Promise<MidiStatus> {
  return request("/api/midi/connect", { method: "POST" });
}

export async function panicMidi(): Promise<MidiStatus> {
  return request("/api/midi/panic", { method: "POST" });
}

export async function selectPatch(id: string): Promise<{ messages: number[][]; status: MidiStatus }> {
  return request(`/api/patches/${id}/select`, { method: "POST" });
}

export async function auditionPatch(id: string): Promise<AuditionResponse> {
  return request(`/api/patches/${id}/audition`, { method: "POST" });
}

export async function fetchAudition(id: string): Promise<AuditionAsset | null> {
  return request(`/api/patches/${id}/audition`);
}

export async function updateFavorite(id: string, favorite: boolean): Promise<Patch> {
  return request(`/api/patches/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ favorite })
  });
}

export async function aiSearch(query: string): Promise<AiSearchResponse> {
  return request("/api/ai/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query })
  });
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}
