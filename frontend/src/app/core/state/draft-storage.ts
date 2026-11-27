import { InjectionToken } from '@angular/core';

/** What we persist: only the title and the abstract text (see PLAN.md). */
export interface Draft {
  readonly title: string;
  readonly abstract: string;
}

export const DRAFT_STORAGE_KEY = 'thesischeck.draft.v1';

export const TITLE_MAX_LENGTH = 120;

/** Normalizes a title: trimmed and at most TITLE_MAX_LENGTH characters. */
export function normalizeTitle(title: string): string {
  return title.trim().slice(0, TITLE_MAX_LENGTH).trim();
}

/** Web storage used for the draft; `null` when unavailable (private mode, blocked cookies…). */
export const DRAFT_STORAGE = new InjectionToken<Storage | null>('DRAFT_STORAGE', {
  providedIn: 'root',
  factory: () => {
    try {
      return globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  },
});

const EMPTY_DRAFT: Draft = Object.freeze({ title: '', abstract: '' });

/** Reads the stored draft; corrupted or missing data yields an empty draft. Never throws. */
export function loadDraft(storage: Storage | null): Draft {
  try {
    const raw = storage?.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return EMPTY_DRAFT;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return EMPTY_DRAFT;
    const { title, abstract } = value as Record<string, unknown>;
    return {
      title: typeof title === 'string' ? normalizeTitle(title) : '',
      abstract: typeof abstract === 'string' ? abstract : '',
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

/** Writes the draft; returns false if storage is unavailable or full. */
export function saveDraft(storage: Storage | null, draft: Draft): boolean {
  if (!storage) return false;
  try {
    storage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
