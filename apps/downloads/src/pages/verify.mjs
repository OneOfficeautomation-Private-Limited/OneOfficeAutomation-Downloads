// Verify a download: in the browser (static/dl.js works out the SHA-256 on this computer, nothing is uploaded), with
// the product's own command, or by working out the SHA-256 by hand on Windows, macOS or Linux.
import { versionOf } from '../data/model.mjs';
import { esc, icon } from '../lib/html.mjs';
import { shell, SITE, slimHero } from '../components/shell.mjs';

/** The checksums the browser check compares with: every file of the releases shown that has one. */
export function knownHashes(releases) {
  return releases.flatMap((r) => r.files.filter((f) => f.sha256).map((f) => ({ name: f.name, sha256: f.sha256, version: versionOf(r) })));
}

export function verifyPage({ history = true, releases = [] } = {}) {
  const known = knownHashes(releases);
  const hero = slimHero({ crumbs: [['Verify a download']], title: 'Verify a download', root: '',
    lead: 'Every release comes with a manifest signed with the ONEOFFICEAUTOMATION vendor key. It lists each file\'s name, size and SHA-256.' });
  const browser = known.length ? `<section class="card check-here" id="check-here" aria-labelledby="v-browser" data-known="${esc(JSON.stringify(known))}" hidden>
<div class="dl-card-head">${icon('check')}<h2 id="v-browser">Check a file in this browser</h2></div>
<p>Choose the file you downloaded. Its SHA-256 is worked out on this computer and compared with the signed manifest's value. The file is not uploaded.</p>
<p><label class="file-pick"><span class="btn secondary">Choose a file</span><input type="file" id="check-file"></label></p>
<p class="check-result" id="check-result" role="status" aria-live="polite"></p>
<p class="muted small">A large file takes a few seconds and needs as much free memory as its size.</p>
</section>\n` : '';
  const body = `${browser}<div class="cols-2 verify">
<section class="card" aria-labelledby="v-installed">
<div class="dl-card-head">${icon('shield')}<h2 id="v-installed">With ONEOFFICEAUTOMATION already installed</h2></div>
<p>Put the downloads and <code>ooa-VERSION.manifest.json</code> in one folder, then run:</p>
<pre><code>ooa release verify ooa-VERSION.manifest.json --dir C:\\downloads</code></pre>
<ul class="need-list compact">
<li><span class="badge ok">PASS</span><span>The file matches the signed manifest.</span></li>
<li><span class="badge bad">FAIL</span><span>The file was changed: do not install it.</span></li>
</ul>
<p class="muted small">A changed manifest is refused as a whole.</p>
</section>
<section class="card" aria-labelledby="v-fresh">
<div class="dl-card-head">${icon('code')}<h2 id="v-fresh">Without an earlier install</h2></div>
<p>Work out the file's SHA-256 and compare it with the value on this site:</p>
<h3>Windows</h3>
<pre><code>certutil -hashfile ooa-setup-VERSION.zip SHA256</code></pre>
<h3>macOS</h3>
<pre><code>shasum -a 256 ooa-customer-VERSION.zip</code></pre>
<h3>Linux</h3>
<pre><code>sha256sum ooa-customer-VERSION.zip</code></pre>
<p class="muted small">The two values must be the same, letter for letter.</p>
</section>
</div>
<p class="notice"><span>The Windows MSI is built separately and is not in the signed manifest. Where a checked download matters, install from the setup package.</span></p>
<p><a class="btn" href="index.html">Back to downloads</a></p>`;
  return shell({ title: `Verify a download · ${SITE.title}`, current: 'verify', hero, body, history, scripts: known.length ? ['dl.js'] : [] });
}
