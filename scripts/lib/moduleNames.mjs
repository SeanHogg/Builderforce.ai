export function isTestSourceName(name) {
  return /\.(test|spec)(-util)?\.[cm]?[jt]sx?$/.test(name);
}

export function packageRoot(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

export function isTestFile(file) {
  const name = file.split(/[\\/]/).pop() ?? '';
  return isTestSourceName(name) || /\.config\.[cm]?[jt]s$/.test(name);
}
