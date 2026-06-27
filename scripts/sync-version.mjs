import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const versionPattern = /^\d+\.\d+\.\d+$/;
const readmeVersionLinePattern = /^((?:CurrentVersion|\u5f53\u524d\u7248\u672c)[:\uff1a]\s*)`[^`]+`$/m;
const readmeVersionTargets = ['README.md', 'docs/README.zh-CN.md'];

const version = readVersion();

syncJsonVersion('manifest.json', (manifest) => {
  manifest.version = version;
});
syncJsonVersion('package.json', (packageJson) => {
  packageJson.version = version;
});
syncJsonVersion('package-lock.json', (packageLock) => {
  packageLock.version = version;
  if (packageLock.packages?.['']) {
    packageLock.packages[''].version = version;
  }
});
syncReadmeVersions();

console.log(`Synced SidePilot version ${version} from VERSION.`);

/**
 * Reads the only manually edited release version and validates the Chrome
 * extension compatible three-part format before any generated files are
 * updated.
 */
function readVersion() {
  const value = readText('VERSION').trim();
  if (!versionPattern.test(value)) {
    throw new Error('VERSION must contain a three-part numeric version, for example 1.0.0.');
  }
  return value;
}

/**
 * Applies a targeted JSON mutation while preserving the file's existing
 * newline style, which keeps version sync diffs limited to the intended fields.
 */
function syncJsonVersion(relativePath, mutate) {
  const source = readText(relativePath);
  const json = JSON.parse(source);
  mutate(json);
  writeTextIfChanged(relativePath, formatJsonLikeSource(json, source));
}

/**
 * Rewrites every visible README version line from VERSION so English and
 * Chinese documentation remain generated reflections of the release source of
 * truth.
 */
function syncReadmeVersions() {
  for (const relativePath of readmeVersionTargets) {
    const source = readText(relativePath);
    if (!readmeVersionLinePattern.test(source)) {
      throw new Error(`${relativePath} must contain a current version line in the form: current version label plus \`x.y.z\`.`);
    }
    const next = source.replace(readmeVersionLinePattern, `$1\`${version}\``);
    writeTextIfChanged(relativePath, next);
  }
}

/**
 * Formats JSON with the repository's two-space indentation while matching the
 * original line endings so Windows and CI runs produce identical content.
 */
function formatJsonLikeSource(json, source) {
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  return `${JSON.stringify(json, null, 2).replace(/\n/g, newline)}${newline}`;
}

/**
 * Reads repository text files as UTF-8 from the project root so all version
 * sync targets use the same path resolution behavior.
 */
function readText(relativePath) {
  return readFileSync(join(root, relativePath), 'utf8');
}

/**
 * Skips no-op writes so commands that already match VERSION do not churn file
 * timestamps or create unnecessary working-tree noise.
 */
function writeTextIfChanged(relativePath, content) {
  const fullPath = join(root, relativePath);
  if (readFileSync(fullPath, 'utf8') === content) return;
  writeFileSync(fullPath, content, 'utf8');
}
