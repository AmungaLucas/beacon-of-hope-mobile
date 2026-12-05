declare module '@bhope/bible-data' {
  // Metro resolves this name to the bundled offline Bible asset —
  // assets/bibles/bible.db (prebuilt SQLite) on native,
  // assets/bibles/offline.pack (chunked JSON) on web — so the import value is
  // the asset module reference handed to expo-asset, not the content itself.
  const assetModule: number;
  export default assetModule;
}
declare module '@bhope/bible-meta' {
  // Metro resolves this name to config/bible-meta.json, the small descriptor
  // generated beside bible.db by scripts/build-bible-db.mjs. It is compiled as
  // a normal (tiny) JSON module — safe for Hermes, unlike the verse payload.
  export interface BibleMetaVersion {
    id: string;
    language: 'en' | 'sw';
    name: string;
    abbreviation: string;
    copyright: string;
    source: 'offline';
    sourceUrl?: string;
    licenseUrl?: string;
  }
  export interface BibleMeta {
    fingerprint: string;
    totalVerses: number;
    counts: Record<string, number>;
    coverage: Record<string, { books: number; chapters: number; verses: number }>;
    versions: BibleMetaVersion[];
  }
  const meta: BibleMeta;
  export default meta;
}
