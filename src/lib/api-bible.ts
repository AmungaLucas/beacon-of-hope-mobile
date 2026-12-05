import type { Reference, Verse } from '@bhope/shared';
import { api } from './api';

interface PassageResponse {
  verses?: { verse: number; text: string }[];
}

// Read only the selected passage. Licensed editions are online; the complete
// local library and offline text searches always use the bundled open texts.
export async function fetchApiPassage(reference: Reference, version: string): Promise<Verse[]> {
  const wholeChapter = reference.verseStart === undefined && reference.verseEnd === undefined;
  const first = reference.verseStart ?? 1;
  const last = wholeChapter ? 176 : (reference.verseEnd ?? first);
  const rows = new Map<number, Verse>();
  for (let start = first; start <= last; start += 40) {
    const end = Math.min(start + 39, last);
    let response: PassageResponse;
    try {
      response = await api<PassageResponse>(
        `/bible/passage?translation=${encodeURIComponent(version)}&bookId=${reference.bookId}&chapter=${reference.chapter}&verseStart=${start}&verseEnd=${end}`,
      );
    } catch (error) {
      if (
        wholeChapter &&
        rows.size &&
        error instanceof Error &&
        error.message.includes('[PASSAGE_NOT_FOUND]')
      )
        break;
      throw error;
    }
    const fetched = (response.verses ?? []).filter(
      (verse) =>
        Number.isInteger(verse.verse) &&
        verse.verse >= start &&
        verse.verse <= end &&
        typeof verse.text === 'string' &&
        verse.text.trim(),
    );
    if (!fetched.length) {
      if (wholeChapter && rows.size) break;
      throw new Error('This passage is not available in the selected online edition.');
    }
    for (const verse of fetched)
      rows.set(verse.verse, {
        version,
        bookId: reference.bookId,
        chapter: reference.chapter,
        verse: verse.verse,
        text: verse.text.trim(),
      });
    if (wholeChapter && Math.max(...fetched.map((verse) => verse.verse)) < end) break;
  }
  return [...rows.values()].sort((a, b) => a.verse - b.verse);
}
