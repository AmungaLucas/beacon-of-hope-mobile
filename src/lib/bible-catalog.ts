import { bible } from './bible-data';
import { apiBibleVersions, type OfflineBibleVersion, type Language } from '@bhope/shared';

// Re-exported so callers (and tests) can flush the asynchronous pack load.
export { loadBibleData } from './bible-data';

export function getBibleLanguage(version: string): Language {
  if (version === 'en' || version === 'sw') return version;
  if (apiBibleVersions.some((edition) => edition.id === version)) return 'en';
  const language = bible.versions.find((item) => item.id === version)?.language;
  if (language === 'en' || language === 'sw') return language;
  throw new Error('This Bible edition is not installed on this device.');
}

export function getBibleVersion(selection: string): OfflineBibleVersion {
  const remote = apiBibleVersions.find((item) => item.id === selection);
  if (remote) return { ...remote, language: 'en', abbreviation: remote.short, source: 'api' };
  const edition = bible.versions.find((item) => item.id === selection);
  if (edition) return edition;
  if (selection === 'en' || selection === 'sw') {
    const translated = bible.versions.find((item) => item.language === selection);
    if (translated) return translated;
  }
  throw new Error('This Bible edition is not installed on this device.');
}

export function getSavedVerseLanguage(version: string): Language {
  try {
    return getBibleLanguage(version);
  } catch {
    // Preserve saved text from an edition that was removed from the library.
    // Legacy saves use en/sw, handled above; unknown editions use the app's
    // English canonical book names without claiming another translation.
    return 'en';
  }
}

export function restoreBibleEdition(
  preferred: string | null,
  language: Language,
): OfflineBibleVersion {
  if (preferred) {
    try {
      return getBibleVersion(preferred);
    } catch {
      // An edition can be removed between releases; keep the language's
      // bundled reading available without altering any saved text.
    }
  }
  return getBibleVersion(language);
}
