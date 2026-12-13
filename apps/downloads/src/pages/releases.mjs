// All releases: the page kit's list (look A), one row per file. releases.js filters and pages it in the browser.
import { kindOf, PLATFORMS, PRODUCT } from '../data/kinds.mjs';
import { lineLabel, releaseHref, versionLine, versionOf } from '../data/model.mjs';
import { esc, fileHref, size, svg, time } from '../lib/html.mjs';
import { ruleFor } from '../data/rules.mjs';
import { applyList, hrefWith, listState, renderListPage } from '../../../../packages/portal-frame/kit.mjs';
import { makeT } from '../../../../packages/portal-frame/text.mjs';
import { LANG, shell, SITE } from '../components/shell.mjs';

const CHANNELS = [{ value: 'general', label: 'General release' }, { value: 'preview', label: 'Sandbox preview' }];
const PLATFORM_TITLE = Object.fromEntries(PLATFORMS.map((p) => [p.id, p.title]));
const productOrder = (a, b) => (a === PRODUCT ? -1 : b === PRODUCT ? 1 : a.localeCompare(b));
const byLine = (a, b) => b.localeCompare(a, 'en', { numeric: true });
export const LIST_BASE = '/releases/';
const SEARCH_IN = ['name', 'tag', 'version', 'fileName', 'label', 'product'];

/** One row per file of every release: newest release first, each release's files in the order of the download cards. */
export function fileRows(releases) {
  const order = PLATFORMS.map((p) => p.id);
  return releases.flatMap((r) => r.files.map((f) => ({ ...f, kind: kindOf(f.name) }))
    .sort((a, b) => order.indexOf(a.kind.platform) - order.indexOf(b.kind.platform) || a.kind.order - b.kind.order || a.name.localeCompare(b.name))
    .map((f) => ({
      release: r, file: f, name: r.name, tag: r.tag, version: versionOf(r), line: versionLine(r), channel: r.preview ? 'preview' : 'general',
      product: f.kind.product, platform: f.kind.platform, fileName: f.name, label: f.kind.label,
    })));
}

/** The list's filters, offering only the values the releases have. */
export function listFilters(rows) {
  const uniq = (key) => [...new Set(rows.map((x) => x[key]))];
  return [
    { name: 'product', label: 'Product', options: uniq('product').sort(productOrder).map((v) => ({ value: v, label: v })) },
    { name: 'channel', label: 'Channel', options: CHANNELS.filter((c) => rows.some((x) => x.channel === c.value)) },
    { name: 'line', label: 'Version', options: uniq('line').sort(byLine).map((v) => ({ value: v, label: lineLabel(v) })) },
    { name: 'platform', label: 'Platform', options: PLATFORMS.filter((p) => rows.some((x) => x.platform === p.id)).map((p) => ({ value: p.id, label: p.title })) },
  ];
}

/** The grouped list on the left: one group per product, then its version lines. Each entry is a link with its filters. */
function productGroups(rows, filters) {
  return filters[0].options.map(({ value: product }) => {
    const mine = rows.filter((x) => x.product === product);
    const lines = [...new Set(mine.map((x) => x.line))].sort(byLine);
    return {
      label: product, count: mine.length, open: true,
      items: [
        { label: 'All versions', count: mine.length, href: hrefWith(LIST_BASE, '', { product }) },
        ...lines.map((line) => ({ label: lineLabel(line), count: mine.filter((x) => x.line === line).length, href: hrefWith(LIST_BASE, '', { product, line }) })),
      ],
    };
  });
}

function fileCell(x) {
  const sha = x.file.sha256
    ? `<code class="sha-value" title="Click to select the whole value">${esc(x.file.sha256)}</code>`
    : `<span class="muted small">${x.release.signedManifest ? 'No SHA-256: not in the signed manifest' : 'No SHA-256: no valid signed manifest'}</span>`;
  return `<span class="dl-cell"><strong>${esc(x.label || x.fileName)}</strong><span class="mono">${esc(x.fileName)}</span>${sha}</span>`;
}

const COLUMNS = [
  { key: 'name', label: 'Release', width: 14, html: (x) => `<span class="dl-cell"><a href="${esc(releaseHref(x.release))}" title="${esc(x.name)}">${esc(x.tag)}</a>${x.channel === 'preview' ? '<span class="badge warn">Preview</span>' : ''}</span>` },
  { key: 'fileName', label: 'File and SHA-256', width: 32, cls: 'wrap', html: fileCell },
  { key: 'version', label: 'Version', width: 8, cls: 'mono' },
  { key: 'date', label: 'Date', width: 12, html: (x) => time(x.release.published) },
  { key: 'platform', label: 'Platform', width: 10, html: (x) => esc(PLATFORM_TITLE[x.platform] ?? x.platform) },
  { key: 'size', label: 'Size', width: 6, cls: 'num', html: (x) => size(x.file.size) },
  { key: 'download', label: 'Download', width: 10, html: (x) => `<a class="dl-get" data-rule="${esc(ruleFor(x.file))}" href="${fileHref(x.file)}">${svg('download')}Download<span class="sr-only"> ${esc(x.fileName)}</span></a>` },
];

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/**
 * The list of releases. A static site has no server to read the address, so the page is built for the plain address
 * (newest first, page 1) and holds every row in a <template>; releases.js filters and pages those rows in the browser
 * from the address (?q=…&product=…&page=2), with the kit's own links, chips and pager. Without the script the plain
 * page still works: the first page, the list's links and each release's own page.
 */
export function allPage(releases, { sample = false } = {}) {
  const root = '../';
  const t = makeT(LANG);
  const rows = fileRows(releases);
  const filters = rows.length ? listFilters(rows) : [];
  const state = listState('', { filters });
  const common = {
    t, base: LIST_BASE, query: '', eyebrow: 'Downloads', title: 'All releases',
    intro: 'Every published release, newest first: each file with its size, SHA-256 and download link.',
    badges: [plural(releases.length, 'release', 'releases'), plural(rows.length, 'file', 'files')],
    search: { placeholder: 'Find a release or file' }, filters, state,
    groups: rows.length ? productGroups(rows, filters) : [], groupsLabel: 'Products',
    columns: COLUMNS, empty: { title: 'No releases are published yet.', hint: 'Come back soon.' },
  };
  const page = renderListPage({ ...common, result: applyList(rows, state, { searchIn: SEARCH_IN, filters }) });
  // every row, in the kit's own markup, with the values releases.js filters on
  const all = renderListPage({ ...common, result: { rows, total: rows.length, pages: 1, page: 1, from: 1, to: rows.length } });
  let i = 0;
  const tbody = rows.length ? all.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].replace(/<tr>/g, () => {
    const x = rows[i++];
    const find = SEARCH_IN.map((k) => String(x[k] ?? '')).join(' ').toLowerCase();
    return `<tr data-product="${esc(x.product)}" data-channel="${esc(x.channel)}" data-line="${esc(x.line)}" data-platform="${esc(x.platform)}" data-find="${esc(find)}">`;
  }) : '';
  const words = Object.fromEntries(['kit.showing', 'kit.removeFilter', 'kit.clearAll', 'kit.none', 'kit.noneHint', 'kit.prev', 'kit.next', 'kit.page', 'kit.rowsPerPage'].map((k) => [k, t(k)]));
  const filterData = filters.map((f) => ({ name: f.name, label: f.label, options: f.options }));
  let body = '';
  if (sample) body += '<p class="notice warn"><span><strong>Sample data</strong> signed with a test key.</span></p>\n';
  body += `<div class="dl-list" data-base="${esc(LIST_BASE)}" data-filters="${esc(JSON.stringify(filterData))}" data-words="${esc(JSON.stringify(words))}">
${page}
</div>
<template id="dl-rows"><table><tbody>${tbody}</tbody></table></template>
<p class="muted small">For scripts: <a href="${root}releases.json">releases.json</a> and <a href="${root}latest.json">latest.json</a>. To check a file, see <a href="${root}verify.html">Verify a download</a>.</p>\n`;
  return shell({ title: `All releases · ${SITE.title}`, current: 'all', body, root, scripts: ['releases.js'] });
}
