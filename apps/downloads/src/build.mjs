// Builds downloads.oneofficeautomation.com into a folder of static files.
//   node src/build.mjs --out dist [--repo OWNER/NAME] [--sample]
// Reads GITHUB_TOKEN when set (higher GitHub rate limit; not needed for the public customer repository).
// Fails (exit 1) when GitHub cannot be read, so a failed run never replaces the live site with an empty page.
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publicKey, VENDOR_PUBLIC_KEY } from './manifest.mjs';
import { DEFAULT_REPO, fetchReleases } from './releases.mjs';
import { allPage, indexPage, latestJson, notFoundPage, releasesJson, verifyPage } from './render.mjs';
import { sampleGitHub } from './sample.mjs';

const here = dirname(fileURLToPath(import.meta.url));

function args(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--sample') o.sample = true;
    else if (a.startsWith('--')) o[a.slice(2)] = argv[++i];
  }
  return o;
}

export async function build({ out, repo = DEFAULT_REPO, sample = false, token, now = new Date() }) {
  const src = sample ? sampleGitHub() : { fetchImpl: fetch, key: publicKey(VENDOR_PUBLIC_KEY) };
  const releases = await fetchReleases({ repo, token, key: src.key, fetchImpl: src.fetchImpl });
  await rm(out, { recursive: true, force: true });
  await mkdir(join(out, 'releases'), { recursive: true });
  await copyFile(resolve(here, '../../../packages/brand/brand.css'), join(out, 'brand.css'));
  await writeFile(join(out, 'index.html'), indexPage(releases, { sample }));
  await writeFile(join(out, 'releases', 'index.html'), allPage(releases, { sample }));
  await writeFile(join(out, 'verify.html'), verifyPage());
  await writeFile(join(out, '404.html'), notFoundPage());
  await writeFile(join(out, 'releases.json'), releasesJson(releases));
  await writeFile(join(out, 'latest.json'), latestJson(releases, now.toISOString()));
  await writeFile(join(out, 'robots.txt'), 'User-agent: *\nAllow: /\n');
  return releases;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const o = args(process.argv.slice(2));
  if (!o.out) { console.error('Usage: node src/build.mjs --out DIR [--repo OWNER/NAME] [--sample]'); process.exit(2); }
  try {
    const releases = await build({ out: o.out, repo: o.repo, sample: Boolean(o.sample), token: process.env.GITHUB_TOKEN });
    const unsigned = releases.filter((r) => !r.signedManifest).length;
    console.log(`Wrote ${o.out} with ${releases.length} release(s)${unsigned ? `; ${unsigned} without a valid signed manifest` : ''}${o.sample ? ' (SAMPLE data)' : ''}.`);
  } catch (e) {
    console.error(`Build failed: ${e.message}`);
    process.exit(1);
  }
}
