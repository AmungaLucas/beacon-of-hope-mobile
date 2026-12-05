import { getToken } from './session';
import { createApiClient, normalizeApiUrl } from './api-core';

let configurationError = '';
let configuredUrl = '';
try {
  configuredUrl = normalizeApiUrl(process.env.EXPO_PUBLIC_API_URL);
} catch {
  configurationError =
    'The API address is invalid. Check EXPO_PUBLIC_API_URL; your Bible and notebook remain available offline.';
}
export const apiUrl = configuredUrl;
const request = createApiClient(apiUrl, getToken);

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (configurationError) throw new Error(configurationError);
  return request<T>(path, options);
}

// --- Community verse thoughts (public, verse-keyed, shared across versions) ---
export interface ThoughtItem {
  id: string;
  name: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  edited: boolean;
  mine: boolean;
  likes: number;
  liked: boolean;
  replyCount?: number;
  replies?: ThoughtItem[];
}
export interface ThoughtThread {
  total: number;
  contributors: number;
  items: ThoughtItem[];
}
export interface ThoughtChapter {
  thoughts: number;
  contributors: number;
  verses: { verse: number; thoughts: number; contributors: number }[];
}
export interface ThoughtSummary {
  books: { bookId: number; contributors: number }[];
  chapters: { bookId: number; chapter: number; contributors: number; thoughts: number }[];
}
export interface ThoughtDraftInput {
  parentThoughtId?: string;
  clientUuid: string;
  bookId: number;
  chapter: number;
  verse: number;
  body: string;
}
export async function fetchThoughtSummary(signal?: AbortSignal): Promise<ThoughtSummary> {
  return api<ThoughtSummary>('/bible/thoughts/summary', { signal });
}
export async function fetchThoughtChapter(
  bookId: number,
  chapter: number,
  signal?: AbortSignal,
): Promise<ThoughtChapter> {
  return api<ThoughtChapter>(`/bible/thoughts/chapter?bookId=${bookId}&chapter=${chapter}`, { signal });
}
export async function fetchThoughtVerse(
  bookId: number,
  chapter: number,
  verse: number,
  signal?: AbortSignal,
): Promise<ThoughtThread> {
  return api<ThoughtThread>(`/bible/thoughts/verse?bookId=${bookId}&chapter=${chapter}&verse=${verse}`, { signal });
}
export async function postThought(input: {
  bookId: number;
  chapter: number;
  verse: number;
  body: string;
  parentThoughtId?: string;
  clientUuid?: string;
}): Promise<ThoughtItem> {
  return api<ThoughtItem>('/bible/thoughts', { method: 'POST', body: JSON.stringify(input) });
}
export async function likeThought(id: string): Promise<{ ok: boolean; liked: boolean; likes: number }> {
  return api<{ ok: boolean; liked: boolean; likes: number }>(`/bible/thoughts/${id}/like`, { method: 'POST' });
}
export async function editThought(id: string, body: string): Promise<ThoughtItem> {
  return api<ThoughtItem>(`/bible/thoughts/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) });
}
export async function deleteThought(id: string): Promise<void> {
  await api(`/bible/thoughts/${id}`, { method: 'DELETE' });
}
export async function reportThought(id: string, reason?: string): Promise<void> {
  await api(`/bible/thoughts/${id}/report`, { method: 'POST', body: JSON.stringify({ reason: reason ?? '' }) });
}
export async function syncThoughtDrafts(
  items: ThoughtDraftInput[],
): Promise<{ results: { clientUuid: string; status: string; id?: string }[] }> {
  return api<{ results: { clientUuid: string; status: string; id?: string }[] }>('/bible/thoughts/sync', {
    method: 'POST',
    body: JSON.stringify({ items: items.slice(0, 50) }),
  });
}
