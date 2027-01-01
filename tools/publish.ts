/**
 * Puts the game on GitHub Pages: builds plain files and pushes them to the gh-pages branch.
 *   npx tsx tools/publish.ts          build and publish
 *   npx tsx tools/publish.ts serve    build, then try it at http://localhost:3220/<repository>
 * It never switches your branch and never touches your files or staged changes.
 */
import { execFileSync, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';

const OUT = '.web',
  INDEX = resolve('.git/pages-index');
const git = (args: string[], env: Record<string, string> = {}) =>
  execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const [, owner, repo] = git(['remote', 'get-url', 'origin']).match(/github\.com[/:]([^/]+)\/(.+?)(?:\.git)?$/) ?? [];
if (!owner) throw new Error('The "origin" remote is not a GitHub repository.');
const root = `/${repo}`,
  site = `https://${owner.toLowerCase()}.github.io${root}`;

execSync('npm run build', {
  stdio: 'inherit',
  env: { ...process.env, WEB: '1', NEXT_PUBLIC_ROOT: root, NEXT_PUBLIC_SITE_URL: site },
});
writeFileSync(join(OUT, '.nojekyll'), ''); // otherwise GitHub drops the _next folder

if (process.argv[2] === 'serve') {
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
    '.glb': 'model/gltf-binary',
    '.txt': 'text/plain',
  };
  const base = resolve(OUT);
  createServer((q, r) => {
    const path = decodeURIComponent(q.url!.split('?')[0]),
      file = resolve(base, `.${path.slice(root.length) || '/'}`, path.endsWith('/') || path === root ? 'index.html' : '');
    if (
      !path.startsWith(root) ||
      (file !== base && !file.startsWith(base + sep)) ||
      !existsSync(file) ||
      !statSync(file).isFile()
    ) {
      r.writeHead(404).end();
      return;
    }
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
  }).listen(3220, '127.0.0.1', () => console.log(`http://localhost:3220${root}/`));
} else {
  rmSync(INDEX, { force: true });
  const env = { GIT_INDEX_FILE: INDEX };
  git(['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', `--work-tree=${resolve(OUT)}`, 'add', '-A', '-f', '.'], env);
  const tree = git(['write-tree'], env);
  rmSync(INDEX, { force: true });
  const live = git(['ls-remote', 'origin', 'refs/heads/gh-pages']).split('\t')[0];
  if (live) git(['fetch', 'origin', 'gh-pages']);
  // same author address as the last commit, so a private email stays private
  const mail = git(['log', '-1', '--format=%ae']),
    who = { GIT_AUTHOR_EMAIL: mail, GIT_COMMITTER_EMAIL: mail };
  const commit = git(
    ['commit-tree', tree, ...(live ? ['-p', live] : []), '-m', `Publish ${git(['rev-parse', '--short', 'HEAD'])}`],
    who,
  );
  git(['push', 'origin', `${commit}:refs/heads/gh-pages`]);
  console.log(`Published. ${site}/ updates in a minute or two.`);
}
