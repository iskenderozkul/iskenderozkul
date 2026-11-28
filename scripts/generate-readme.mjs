import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  captureUrlToPng,
  findBrowserBinary,
  generateFallbackSvg,
  renderCustomCardToPng
} from './capture-previews.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT_DIR, 'config', 'projects.json');
const PREVIEWS_DIR = path.join(ROOT_DIR, 'assets', 'previews');
const README_PATH = path.join(ROOT_DIR, 'README.md');

const PREVIEW_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.svg'];

function githubHeaders() {
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'iskenderozkul-profile-readme'
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.json();
}

async function fetchTextSafe(url) {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': 'iskenderozkul-profile-readme' } });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function findApkInRepo(username, repoName, branch = 'main') {
  try {
    const tree = await fetchJson(
      `https://api.github.com/repos/${username}/${repoName}/git/trees/${branch}?recursive=1`
    );
    const apks = (tree.tree || [])
      .filter((item) => /\.apk$/i.test(item.path))
      .map((item) => item.path);
    if (apks.length > 0) {
      const preferred = apks.find((p) => /latest\.apk$/i.test(p)) || apks[0];
      return `https://github.com/${username}/${repoName}/raw/${branch}/${preferred}`;
    }
  } catch {
    // Ignore tree lookup errors.
  }

  try {
    const release = await fetchJson(`https://api.github.com/repos/${username}/${repoName}/releases/latest`);
    const asset = (release.assets || []).find((a) => /\.(apk|exe|zip)$/i.test(a.name));
    if (asset?.browser_download_url) {
      return asset.browser_download_url;
    }
  } catch {
    // No releases found.
  }
  return null;
}

async function findReadmeImage(username, repoName, branch = 'main') {
  for (const name of ['README.md', 'readme.md', 'Readme.md']) {
    const md = await fetchTextSafe(`https://raw.githubusercontent.com/${username}/${repoName}/${branch}/${name}`);
    if (!md) continue;
    const matches = [...md.matchAll(/!\[[^\]]*\]\(([^)\s]+)|<img[^>]+src=['"]([^'"]+)['"]/gi)];
    for (const m of matches) {
      const rawUrl = m[1] || m[2];
      if (!rawUrl) continue;
      if (/shields\.io|github\.com\/.*\/badge|actions\/workflows/i.test(rawUrl)) continue;
      if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
      const cleaned = rawUrl.replace(/^\.?\//, '');
      return `https://raw.githubusercontent.com/${username}/${repoName}/${branch}/${cleaned}`;
    }
    break;
  }
  return null;
}

/**
 * Auto-detect the best demo, simulation, or download URL for newly added repositories.
 */
async function detectDemoInfo(repo, username) {
  const branch = repo.default_branch || 'main';
  const pagesUrl = `https://${username}.github.io/${repo.name}/`;

  if (repo.homepage && /^https?:\/\//i.test(repo.homepage)) {
    const isApk = /\.apk(\?|$)/i.test(repo.homepage);
    return {
      demoUrl: repo.homepage,
      demoLabel: isApk ? 'Son APK İndir' : 'Canlı Demo / Simülasyon',
      kind: isApk ? 'apk' : 'demo',
      captureUrl: isApk ? null : repo.homepage
    };
  }

  if (repo.has_pages) {
    const html = await fetchTextSafe(pagesUrl);
    if (html) {
      const isJekyllDocs = /name="generator"\s+content="Jekyll/i.test(html) && !/<canvas/i.test(html);
      if (!isJekyllDocs) {
        const isSim = /sim|three|webgl|3d|3b|cad/i.test(`${repo.name} ${repo.description || ''} ${html.slice(0, 2000)}`);
        return {
          demoUrl: pagesUrl,
          demoLabel: isSim ? '3B Simülasyonu Aç' : 'Web Uygulamasını Aç',
          kind: isSim ? 'simulation' : 'demo',
          captureUrl: pagesUrl
        };
      }
      const apkUrl = await findApkInRepo(username, repo.name, branch);
      if (apkUrl) {
        return {
          demoUrl: apkUrl,
          demoLabel: 'Son APK İndir',
          secondaryUrl: pagesUrl,
          secondaryLabel: 'Dokümantasyon',
          kind: 'apk',
          captureUrl: null
        };
      }
      return {
        demoUrl: pagesUrl,
        demoLabel: 'Canlı Sayfayı Aç',
        kind: 'demo',
        captureUrl: pagesUrl
      };
    }
  }

  const apkUrl = await findApkInRepo(username, repo.name, branch);
  if (apkUrl) {
    return {
      demoUrl: apkUrl,
      demoLabel: 'Son APK İndir',
      kind: 'apk',
      captureUrl: null
    };
  }

  return {
    demoUrl: repo.html_url,
    demoLabel: 'Repoyu İncele',
    kind: 'repo',
    captureUrl: null
  };
}

function findExistingPreview(repoName) {
  for (const ext of PREVIEW_EXTENSIONS) {
    const full = path.join(PREVIEWS_DIR, `${repoName}${ext}`);
    if (fs.existsSync(full) && fs.statSync(full).size > 200) {
      return full;
    }
  }
  return null;
}

function removeOtherPreviewVariants(repoName, keepPath) {
  for (const ext of PREVIEW_EXTENSIONS) {
    const candidate = path.join(PREVIEWS_DIR, `${repoName}${ext}`);
    if (candidate !== keepPath && fs.existsSync(candidate)) {
      fs.unlinkSync(candidate);
    }
  }
}

async function downloadImageToFile(url, outBasePath) {
  const res = await fetch(url, { headers: { 'User-Agent': 'iskenderozkul-profile-readme' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} downloading image ${url}`);
  }
  const contentType = res.headers.get('content-type') || '';
  let ext = path.extname(new URL(url).pathname).toLowerCase();
  if (!PREVIEW_EXTENSIONS.includes(ext)) {
    if (contentType.includes('png')) ext = '.png';
    else if (contentType.includes('jpeg') || contentType.includes('jpg')) ext = '.jpg';
    else if (contentType.includes('webp')) ext = '.webp';
    else if (contentType.includes('svg')) ext = '.svg';
    else ext = '.png';
  }
  const outPath = `${outBasePath}${ext}`;
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length < 512) {
    throw new Error(`Downloaded image too small (${buffer.length} bytes) from ${url}`);
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buffer);
  return outPath;
}

async function resolvePreviewImage(item, repo, username, { capture, captureAll, browserBin }) {
  fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
  const existing = findExistingPreview(repo.name);
  if (existing && !captureAll) {
    return `./assets/previews/${path.basename(existing)}`;
  }

  const outBase = path.join(PREVIEWS_DIR, repo.name);
  const outPng = `${outBase}.png`;
  const outSvg = `${outBase}.svg`;
  const shouldCapture = capture || captureAll;

  if (shouldCapture) {
    if (item.useFallbackImage && item.fallbackImageUrl) {
      try {
        const downloaded = await downloadImageToFile(item.fallbackImageUrl, outBase);
        removeOtherPreviewVariants(repo.name, downloaded);
        return `./assets/previews/${path.basename(downloaded)}`;
      } catch (err) {
        console.warn(`[warn] Fallback image download failed for ${repo.name}: ${err.message}`);
      }
    }

    if (item.captureUrl && browserBin) {
      try {
        captureUrlToPng(item.captureUrl, outPng, { browserBin });
        removeOtherPreviewVariants(repo.name, outPng);
        return `./assets/previews/${path.basename(outPng)}`;
      } catch (err) {
        console.warn(`[warn] Live screenshot failed for ${repo.name} (${item.captureUrl}): ${err.message}`);
        if (item.fallbackImageUrl) {
          try {
            const downloaded = await downloadImageToFile(item.fallbackImageUrl, outBase);
            removeOtherPreviewVariants(repo.name, downloaded);
            return `./assets/previews/${path.basename(downloaded)}`;
          } catch (dlErr) {
            console.warn(`[warn] Fallback image download failed for ${repo.name}: ${dlErr.message}`);
          }
        }
      }
    }

    if (!item.cardTheme && !item.captureUrl) {
      const readmeImgUrl = await findReadmeImage(username, repo.name, repo.default_branch || 'main');
      if (readmeImgUrl) {
        try {
          const downloaded = await downloadImageToFile(readmeImgUrl, outBase);
          removeOtherPreviewVariants(repo.name, downloaded);
          return `./assets/previews/${path.basename(downloaded)}`;
        } catch (err) {
          console.warn(`[warn] README image download failed for ${repo.name}: ${err.message}`);
        }
      }
    }

    if (browserBin) {
      try {
        renderCustomCardToPng(item, outPng, { browserBin });
        removeOtherPreviewVariants(repo.name, outPng);
        return `./assets/previews/${path.basename(outPng)}`;
      } catch (err) {
        console.warn(`[warn] Custom PNG card render failed for ${repo.name}: ${err.message}`);
      }
    }
  }

  if (existing) {
    return `./assets/previews/${path.basename(existing)}`;
  }

  fs.writeFileSync(outSvg, generateFallbackSvg(item), 'utf8');
  removeOtherPreviewVariants(repo.name, outSvg);
  return `./assets/previews/${path.basename(outSvg)}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeMdCell(str) {
  return String(str ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function encodeBadgeText(str) {
  return encodeURIComponent(String(str).replace(/-/g, '--').replace(/_/g, '__'));
}

function buildBadgeUrl(label, message, color) {
  return `https://img.shields.io/badge/${encodeBadgeText(label)}-${encodeBadgeText(message)}-${color}?style=flat-square`;
}

function buildActionBadge(label, color, iconPrefix = '') {
  const fullLabel = iconPrefix ? `${iconPrefix} ${label}` : label;
  return `https://img.shields.io/badge/${encodeBadgeText(fullLabel)}-${color}?style=flat-square`;
}

function renderCardCell(item) {
  const emojiMap = {
    simulation: '🚀',
    demo: '🌐',
    apk: '📱',
    repo: '📂'
  };
  const colorMap = {
    simulation: '0ea5e9',
    demo: '10b981',
    apk: '8b5cf6',
    repo: '475569'
  };
  const emoji = emojiMap[item.kind] || '🌐';
  const color = colorMap[item.kind] || '0ea5e9';
  const tagsHtml = item.tags.map((t) => `<code>${escapeHtml(t)}</code>`).join(' · ');

  const primaryBtn = `<a href="${escapeHtml(item.demoUrl)}"><img src="${buildActionBadge(item.demoLabel, color, emoji)}" alt="${escapeHtml(item.demoLabel)}" /></a>`;
  const secondaryBtn = item.secondaryUrl
    ? ` <a href="${escapeHtml(item.secondaryUrl)}"><img src="${buildActionBadge(item.secondaryLabel || 'Dokümantasyon', '334155', '📖')}" alt="${escapeHtml(item.secondaryLabel || 'Dokümantasyon')}" /></a>`
    : '';
  const repoBtn = ` <a href="${escapeHtml(item.repoUrl)}"><img src="${buildActionBadge('Repo', '1e293b', '📂')}" alt="Repo" /></a>`;

  return `    <td width="50%" valign="top">
      <a href="${escapeHtml(item.demoUrl)}">
        <img src="${escapeHtml(item.previewPath)}" alt="${escapeHtml(item.title)}" width="100%" />
      </a>
      <br />
      <h3><a href="${escapeHtml(item.repoUrl)}">${escapeHtml(item.title)}</a></h3>
      <p>${escapeHtml(item.summary)}</p>
      <p>${tagsHtml}</p>
      <p>${primaryBtn}${secondaryBtn}${repoBtn}</p>
    </td>`;
}

function buildReadmeMarkdown(config, items) {
  const totalCount = items.length;
  const liveCount = items.filter((i) => i.kind === 'simulation' || i.kind === 'demo').length;
  const today = new Date().toISOString().slice(0, 10);

  const badgeTotal = buildBadgeUrl('Toplam Proje', String(totalCount), '0ea5e9');
  const badgeLive = buildBadgeUrl('Canlı Demo & Simülasyon', String(liveCount), '10b981');
  const badgeProfile = buildBadgeUrl('GitHub', `@${config.username}`, '1e293b');

  const rows = [];
  for (let i = 0; i < items.length; i += 2) {
    const left = renderCardCell(items[i]);
    const right = items[i + 1] ? renderCardCell(items[i + 1]) : '    <td width="50%"></td>';
    rows.push(`  <tr>\n${left}\n${right}\n  </tr>`);
  }

  const indexRows = items
    .map((item) => {
      const primaryLink = `[${item.demoLabel}](${item.demoUrl})`;
      const secondaryLink = item.secondaryUrl ? ` · [${item.secondaryLabel || 'Docs'}](${item.secondaryUrl})` : '';
      const repoLink = `[${item.name}](${item.repoUrl})`;
      const lang = item.language || (item.tags[0] || '-');
      return `| **${escapeMdCell(item.title)}** | ${escapeMdCell(item.summary)} | ${primaryLink}${secondaryLink} | ${repoLink} | \`${escapeMdCell(lang)}\` |`;
    })
    .join('\n');

  return `<!-- AUTO-GENERATED by scripts/generate-readme.mjs — Do not edit README.md directly; edit config/projects.json instead. -->

<div align="center">

# ${config.displayName}

**${config.tagline}**

<p>
  <img src="${badgeTotal}" alt="Toplam Proje" />
  <img src="${badgeLive}" alt="Canlı Demo & Simülasyon" />
  <a href="https://github.com/${config.username}?tab=repositories"><img src="${badgeProfile}" alt="GitHub Profili" /></a>
</p>

GitHub profil giriş sayfası varsayılan olarak yalnızca **6 sabitlenmiş repoyu** gösterir.  
Mevcut ve gelecekte eklenecek **tüm projelerim**, önizleme görselleri ve doğrudan **canlı demo / simülasyon / APK** bağlantılarıyla aşağıda yer alır.

</div>

---

## 🚀 Tüm Projeler & Canlı Önizlemeler

<table>
${rows.join('\n')}
</table>

---

## ⚡ Hızlı Erişim Listesi

| Proje | Açıklama | Hızlı Demo / İndir | Kaynak | Dil |
| :--- | :--- | :--- | :--- | :--- |
${indexRows}

---

<div align="center">
  <sub>Son güncelleme: <code>${today}</code> · Yeni public repolar GitHub Actions ile bu sayfaya otomatik olarak eklenir.</sub>
</div>
`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const capture = args.has('--capture');
  const captureAll = args.has('--capture-all');

  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const excludeSet = new Set(config.exclude || []);
  const orderMap = new Map((config.order || []).map((name, idx) => [name, idx]));

  const reposRaw = await fetchJson(
    `https://api.github.com/users/${config.username}/repos?per_page=100&type=owner&sort=pushed`
  );

  const repos = reposRaw
    .filter((r) => !excludeSet.has(r.name))
    .sort((a, b) => {
      const aHas = orderMap.has(a.name);
      const bHas = orderMap.has(b.name);
      if (aHas && bHas) return orderMap.get(a.name) - orderMap.get(b.name);
      if (aHas) return -1;
      if (bHas) return 1;
      return new Date(b.pushed_at).getTime() - new Date(a.pushed_at).getTime();
    });

  const browserBin = capture || captureAll ? findBrowserBinary() : null;
  if ((capture || captureAll) && !browserBin) {
    console.warn('[warn] No Chromium/Edge binary found; SVG cards will be generated where needed.');
  }

  const items = [];
  for (const repo of repos) {
    const override = config.projects?.[repo.name] || {};
    const detected = override.demoUrl ? null : await detectDemoInfo(repo, config.username);

    const demoUrl = override.demoUrl || detected.demoUrl;
    const demoLabel = override.demoLabel || detected.demoLabel;
    const kind = override.kind || detected.kind;
    const captureUrl = override.captureUrl !== undefined ? override.captureUrl : detected?.captureUrl ?? null;

    const tags =
      override.tags && override.tags.length > 0
        ? override.tags
        : [repo.language, ...(repo.topics || []).slice(0, 2)].filter(Boolean);
    if (tags.length === 0) tags.push('GitHub');

    const item = {
      name: repo.name,
      title: override.title || repo.name,
      summary: override.summary || repo.description || 'GitHub açık kaynak projesi.',
      demoUrl,
      demoLabel,
      secondaryUrl: override.secondaryUrl || detected?.secondaryUrl || null,
      secondaryLabel: override.secondaryLabel || detected?.secondaryLabel || null,
      kind,
      captureUrl,
      fallbackImageUrl: override.fallbackImageUrl || null,
      useFallbackImage: Boolean(override.useFallbackImage),
      cardTheme: override.cardTheme || null,
      tags,
      language: repo.language || '',
      repoUrl: repo.html_url
    };

    item.previewPath = await resolvePreviewImage(item, repo, config.username, {
      capture,
      captureAll,
      browserBin
    });
    items.push(item);
  }

  const readmeContent = buildReadmeMarkdown(config, items);
  fs.writeFileSync(README_PATH, readmeContent, 'utf8');
  console.log(`Generated ${README_PATH} with ${items.length} repositories.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
