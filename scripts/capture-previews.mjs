import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/**
 * Locate a Chromium-based browser binary (Edge or Chrome) for headless capture.
 * Returns null if no supported browser binary is found.
 */
export function findBrowserBinary() {
  const candidates = [];
  if (process.env.BROWSER_BIN) {
    candidates.push(process.env.BROWSER_BIN);
  }

  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
    );
  } else {
    for (const cmd of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge']) {
      try {
        const resolved = execFileSync('which', [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
        if (resolved) candidates.push(resolved);
      } catch {
        // Binary not on PATH; continue checking fallbacks.
      }
    }
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge'
    );
  }

  for (const bin of candidates) {
    if (bin && fs.existsSync(bin)) {
      return bin;
    }
  }
  return null;
}

/**
 * Capture a live URL or local file:// URL to a PNG screenshot using headless Chromium/Edge.
 */
export function captureUrlToPng(
  url,
  outPath,
  { width = 1200, height = 675, budgetMs = 10000, useSwiftShader = true, browserBin = findBrowserBinary() } = {}
) {
  if (!browserBin) {
    throw new Error('No Chromium/Edge binary available for headless screenshot capture.');
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-preview-'));

  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu-sandbox',
    '--ignore-gpu-blocklist',
    '--enable-webgl',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    `--user-data-dir=${userDataDir}`,
    `--window-size=${width},${height}`,
    `--virtual-time-budget=${budgetMs}`,
    `--screenshot=${outPath}`
  ];

  if (useSwiftShader) {
    args.push('--use-gl=angle', '--use-angle=swiftshader');
  }
  args.push(url);

  try {
    execFileSync(browserBin, args, {
      stdio: 'ignore',
      timeout: Math.max(45000, budgetMs + 25000)
    });
  } finally {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }

  if (!fs.existsSync(outPath)) {
    throw new Error(`Screenshot was not written to ${outPath}`);
  }
  const { size } = fs.statSync(outPath);
  if (size <= 10240) {
    throw new Error(`Screenshot too small (${size} bytes) for ${url}`);
  }
  return outPath;
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapText(text, maxChars = 46, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
  }
  return lines;
}

function buildMotifSvg(icon, accent, accent2) {
  if (icon === 'scan3d') {
    return `
      <g transform="translate(760, 125)">
        <circle cx="190" cy="200" r="170" fill="url(#glowA)" opacity="0.22"/>
        <polygon points="190,45 320,120 320,270 190,345 60,270 60,120" fill="none" stroke="${accent}" stroke-width="2.5" opacity="0.85"/>
        <polygon points="190,85 285,140 285,250 190,305 95,250 95,140" fill="${accent}" fill-opacity="0.06" stroke="${accent2}" stroke-width="1.8" stroke-dasharray="6 5"/>
        <line x1="190" y1="45" x2="190" y2="195" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <line x1="60" y1="120" x2="190" y2="195" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <line x1="320" y1="120" x2="190" y2="195" stroke="${accent}" stroke-width="2" opacity="0.7"/>
        <line x1="190" y1="195" x2="190" y2="345" stroke="${accent2}" stroke-width="2" opacity="0.8"/>
        <line x1="190" y1="195" x2="60" y2="270" stroke="${accent2}" stroke-width="1.6" opacity="0.6"/>
        <line x1="190" y1="195" x2="320" y2="270" stroke="${accent2}" stroke-width="1.6" opacity="0.6"/>
        <!-- Point cloud dots -->
        <g fill="${accent}">
          <circle cx="190" cy="45" r="5"/><circle cx="320" cy="120" r="5"/><circle cx="320" cy="270" r="5"/>
          <circle cx="190" cy="345" r="5"/><circle cx="60" cy="270" r="5"/><circle cx="60" cy="120" r="5"/>
          <circle cx="190" cy="195" r="6" fill="#ffffff"/>
          <circle cx="140" cy="145" r="3"/><circle cx="235" cy="140" r="3"/><circle cx="155" cy="235" r="3"/>
          <circle cx="245" cy="225" r="3"/><circle cx="190" cy="115" r="3"/><circle cx="120" cy="195" r="3"/>
          <circle cx="260" cy="195" r="3"/><circle cx="190" cy="265" r="3"/>
        </g>
        <!-- AR scanner corner brackets -->
        <path d="M 20 45 L 20 15 L 50 15 M 330 15 L 360 15 L 360 45 M 20 345 L 20 375 L 50 375 M 330 375 L 360 375 L 360 345"
              fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" opacity="0.7"/>
      </g>`;
  }

  if (icon === 'depthvision') {
    return `
      <g transform="translate(755, 130)">
        <circle cx="195" cy="195" r="175" fill="url(#glowA)" opacity="0.22"/>
        <!-- Concentric depth waves -->
        <circle cx="195" cy="195" r="150" fill="none" stroke="${accent}" stroke-width="1.5" stroke-dasharray="8 6" opacity="0.5"/>
        <circle cx="195" cy="195" r="112" fill="none" stroke="${accent2}" stroke-width="2" opacity="0.75"/>
        <circle cx="195" cy="195" r="74" fill="${accent}" fill-opacity="0.08" stroke="${accent}" stroke-width="2.5"/>
        <circle cx="195" cy="195" r="34" fill="${accent2}" fill-opacity="0.25" stroke="#ffffff" stroke-width="2"/>
        <circle cx="195" cy="195" r="10" fill="#ffffff"/>
        <!-- Depth disparity perspective grid -->
        <path d="M 35 195 L 355 195 M 195 35 L 195 355 M 75 75 L 315 315 M 315 75 L 75 315"
              stroke="${accent2}" stroke-width="1.2" opacity="0.35"/>
        <!-- Stereo / neural depth nodes -->
        <g fill="#f8fafc">
          <circle cx="195" cy="83" r="4.5"/><circle cx="307" cy="195" r="4.5"/>
          <circle cx="195" cy="307" r="4.5"/><circle cx="83" cy="195" r="4.5"/>
          <circle cx="116" cy="116" r="4" fill="${accent}"/><circle cx="274" cy="116" r="4" fill="${accent}"/>
          <circle cx="274" cy="274" r="4" fill="${accent2}"/><circle cx="116" cy="274" r="4" fill="${accent2}"/>
        </g>
      </g>`;
  }

  if (icon === 'humanoid') {
    return `
      <g transform="translate(765, 110)">
        <circle cx="185" cy="215" r="175" fill="url(#glowA)" opacity="0.22"/>
        <!-- Kinematic humanoid wireframe -->
        <circle cx="185" cy="68" r="28" fill="${accent}" fill-opacity="0.12" stroke="${accent}" stroke-width="2.5"/>
        <circle cx="176" cy="65" r="3.5" fill="#f8fafc"/><circle cx="194" cy="65" r="3.5" fill="#f8fafc"/>
        <line x1="185" y1="96" x2="185" y2="122" stroke="${accent2}" stroke-width="3"/>
        <!-- Torso & spine -->
        <polygon points="122,126 248,126 225,248 145,248" fill="${accent}" fill-opacity="0.08" stroke="${accent}" stroke-width="2.5"/>
        <line x1="185" y1="126" x2="185" y2="248" stroke="${accent2}" stroke-width="2" stroke-dasharray="5 4"/>
        <!-- Arms -->
        <polyline points="122,134 74,194 56,262" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="248,134 296,194 314,262" fill="none" stroke="${accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Legs -->
        <polyline points="154,248 144,335 138,415" fill="none" stroke="${accent2}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <polyline points="216,248 226,335 232,415" fill="none" stroke="${accent2}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <!-- Joint actuator rings -->
        <g fill="#070b14" stroke="#f8fafc" stroke-width="2.5">
          <circle cx="122" cy="134" r="7"/><circle cx="248" cy="134" r="7"/>
          <circle cx="74" cy="194" r="6"/><circle cx="296" cy="194" r="6"/>
          <circle cx="185" cy="186" r="7" stroke="${accent}"/>
          <circle cx="154" cy="248" r="7"/><circle cx="216" cy="248" r="7"/>
          <circle cx="144" cy="335" r="6"/><circle cx="226" cy="335" r="6"/>
        </g>
        <g fill="${accent}">
          <circle cx="56" cy="262" r="5"/><circle cx="314" cy="262" r="5"/>
          <circle cx="138" cy="415" r="5"/><circle cx="232" cy="415" r="5"/>
        </g>
      </g>`;
  }

  return `
    <g transform="translate(765, 135)">
      <circle cx="185" cy="190" r="165" fill="url(#glowA)" opacity="0.22"/>
      <rect x="45" y="55" width="280" height="270" rx="22" fill="${accent}" fill-opacity="0.06" stroke="${accent}" stroke-width="2"/>
      <rect x="75" y="90" width="220" height="16" rx="8" fill="${accent}" opacity="0.75"/>
      <rect x="75" y="128" width="160" height="12" rx="6" fill="#94a3b8" opacity="0.5"/>
      <rect x="75" y="156" width="195" height="12" rx="6" fill="#94a3b8" opacity="0.35"/>
      <rect x="75" y="198" width="220" height="86" rx="12" fill="${accent2}" fill-opacity="0.12" stroke="${accent2}" stroke-width="1.5"/>
      <path d="M 95 256 L 140 222 L 185 244 L 235 212 L 275 236" fill="none" stroke="${accent2}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="140" cy="222" r="4.5" fill="#ffffff"/>
      <circle cx="235" cy="212" r="4.5" fill="#ffffff"/>
    </g>`;
}

/**
 * Build a 1200x675 dark-mode technical showcase SVG for repos without a live web canvas.
 */
export function buildCustomCardSvg(repoMeta) {
  const theme = repoMeta.cardTheme || {};
  const accent = theme.accent || '#38bdf8';
  const accent2 = theme.accent2 || '#818cf8';
  const icon = theme.icon || 'generic';
  const kindLabels = {
    apk: 'ANDROID APK · MOBİL UYGULAMA',
    simulation: '3B SİMÜLASYON',
    demo: 'WEB UYGULAMASI',
    repo: 'AÇIK KAYNAK PROJE'
  };
  const badgeText = kindLabels[repoMeta.kind] || 'GITHUB PROJESİ';
  const title = repoMeta.title || repoMeta.name;
  const subtitle = theme.subtitle || repoMeta.summary || '';
  const summaryLines = wrapText(subtitle, 40, 3);
  const tags = (repoMeta.tags || []).slice(0, 4);

  const tagPills = tags
    .map((tag, idx) => {
      const x = 72 + idx * 148;
      return `
        <g transform="translate(${x}, 488)">
          <rect width="134" height="38" rx="19" fill="#1e293b" stroke="${accent}" stroke-opacity="0.45" stroke-width="1.5"/>
          <text x="67" y="24" text-anchor="middle" fill="#e2e8f0" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="16" font-weight="600">${escapeXml(tag)}</text>
        </g>`;
    })
    .join('');

  const summarySvg = summaryLines
    .map(
      (line, i) =>
        `<text x="72" y="${308 + i * 38}" fill="#cbd5e1" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="25" font-weight="400">${escapeXml(line)}</text>`
    )
    .join('\n');

  const actionText = repoMeta.demoLabel || 'Projeyi İncele';
  const titleFontSize = title.length > 20 ? 44 : title.length > 14 ? 52 : 62;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#070b14"/>
      <stop offset="55%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#111c33"/>
    </linearGradient>
    <radialGradient id="glowA" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="barGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="${accent2}"/>
    </linearGradient>
    <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
      <circle cx="2" cy="2" r="1.2" fill="#334155" opacity="0.45"/>
    </pattern>
  </defs>

  <rect width="1200" height="675" fill="url(#bgGrad)"/>
  <rect width="1200" height="675" fill="url(#grid)"/>
  <rect x="0" y="0" width="1200" height="6" fill="url(#barGrad)"/>

  <!-- Left Content -->
  <g>
    <rect x="72" y="76" width="320" height="36" rx="18" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-opacity="0.6" stroke-width="1.5"/>
    <text x="232" y="100" text-anchor="middle" fill="${accent}" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="1.4">${escapeXml(badgeText)}</text>

    <text x="72" y="212" fill="#f8fafc" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="${titleFontSize}" font-weight="800" letter-spacing="-1">${escapeXml(title)}</text>
    <rect x="72" y="236" width="96" height="5" rx="2.5" fill="url(#barGrad)"/>

    ${summarySvg}
    ${tagPills}

    <rect x="72" y="566" width="230" height="46" rx="10" fill="url(#barGrad)"/>
    <text x="187" y="595" text-anchor="middle" fill="#070b14" font-family="Segoe UI, Inter, Arial, sans-serif" font-size="17" font-weight="800">${escapeXml(actionText)}</text>

    <text x="326" y="595" fill="#94a3b8" font-family="Consolas, Monaco, monospace" font-size="17">github.com/iskenderozkul/${escapeXml(repoMeta.name)}</text>
  </g>

  ${buildMotifSvg(icon, accent, accent2)}
</svg>`;
}

/**
 * Generate a standalone SVG fallback preview string when no headless browser is present.
 */
export function generateFallbackSvg(repoMeta) {
  return buildCustomCardSvg(repoMeta);
}

/**
 * Render a bespoke HTML/SVG showcase card to a 1200x675 PNG via headless browser.
 */
export function renderCustomCardToPng(repoMeta, outPath, { browserBin = findBrowserBinary() } = {}) {
  const svg = buildCustomCardSvg(repoMeta);
  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <style>
    html, body { margin: 0; padding: 0; width: 1200px; height: 675px; overflow: hidden; background: #070b14; }
    svg { display: block; width: 1200px; height: 675px; }
  </style>
</head>
<body>${svg}</body>
</html>`;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-card-'));
  const tmpHtml = path.join(tmpDir, 'card.html');
  try {
    fs.writeFileSync(tmpHtml, html, 'utf8');
    return captureUrlToPng(pathToFileURL(tmpHtml).href, outPath, {
      width: 1200,
      height: 675,
      budgetMs: 2000,
      browserBin
    });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
