// The offline Bible data lives in one asset file that is fetched and parsed at
// runtime — never imported as a module, because Metro would compile it into a
// single object literal that Hermes cannot handle reliably (see offline-pack).
// `bible` is a stable object that `loadBibleData()` fills before the app
// reports itself ready, so synchronous readers always see the loaded pack.
import { Asset } from 'expo-asset';
import type { BibleData } from '@bhope/shared';
import { unpackOfflineBible } from './offline-pack';

const EMPTY_PACK: BibleData = {
  fingerprint: '',
  sample: false,
  versions: [],
  verses: [],
};

export const bible: BibleData = EMPTY_PACK;

let loaded: Promise<BibleData> | undefined;

export function loadBibleData(): Promise<BibleData> {
  loaded ??= (async () => {
    const moduleRef = require('@bhope/bible-data') as number | BibleData;
    if (moduleRef && typeof moduleRef === 'object') {
      // BHOPE_BIBLE_MODE=sample resolves the alias to the small demo JSON as a
      // real module. Trusted development data only — never shipped.
      const pack = moduleRef as BibleData;
      Object.assign(bible, pack);
      return bible;
    }
    const asset = Asset.fromModule(moduleRef);
    await asset.downloadAsync();
    const response = await fetch(asset.localUri ?? asset.uri);
    if (!response.ok)
      throw new Error(
        'The offline Bible pack could not be read. Reopen the app and try again.',
      );
    const pack = unpackOfflineBible(await response.json());
    Object.assign(bible, pack);
    return bible;
  })().catch((error) => {
    loaded = undefined;
    throw error;
  });
  return loaded;
}
