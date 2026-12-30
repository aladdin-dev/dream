#!/usr/bin/env node
/**
 * Publishes the production build (dist/) to the gh-pages branch.
 * GitHub Pages is configured to serve that branch, so no GitHub Actions
 * workflow or extended token scopes are required.
 *
 * Usage: pnpm run publish:site   (runs `pnpm build && node scripts/deploy-gh-pages.mjs`)
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
if (!existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html не найден. Сначала выполните: pnpm build');
  process.exit(1);
}

const remote =
  process.argv[2] ??
  execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: root, encoding: 'utf8' }).trim();

const workDir = await mkdtemp(path.join(tmpdir(), 'dream-gh-pages-'));
try {
  await cp(distDir, workDir, { recursive: true });
  await writeFile(path.join(workDir, '.nojekyll'), '');

  const git = (args) => execFileSync('git', args, { cwd: workDir, stdio: 'inherit' });
  git(['init', '-b', 'gh-pages']);
  git(['add', '-A']);
  git([
    '-c',
    'user.name=dream-island-deploy',
    '-c',
    'user.email=actions@users.noreply.github.com',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-m',
    `deploy: publish ${new Date().toISOString()}`,
  ]);
  git(['remote', 'add', 'origin', remote]);
  git(['push', '--force', 'origin', 'gh-pages']);
  console.log('\nГотово: сборка опубликована в ветку gh-pages.');
} finally {
  await rm(workDir, { recursive: true, force: true });
}
