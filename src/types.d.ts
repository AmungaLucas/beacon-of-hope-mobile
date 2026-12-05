declare module '@bhope/bible-data' {
  // Metro resolves this name to the bundled offline Bible asset
  // (assets/bibles/offline.pack), so the import value is the asset module
  // reference handed to expo-asset, not the pack itself.
  const assetModule: number;
  export default assetModule;
}
