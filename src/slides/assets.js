// Vite supplies the same names for served files and embedded data URIs.
export function bundledAsset(name, files) {
  const key = String(name).replace(/^\.\//, '');
  return files[key] ?? files['assets/' + key];
}

export function assetURL(name, files) {
  const found = bundledAsset(name, files);
  if (found) return found;
  const path = /^(?:[a-z]+:|[./]|fonts\/|assets\/)/i.test(name) ? name : 'assets/' + name;
  return new URL(path, document.baseURI).href;
}
