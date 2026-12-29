/**
 * Share images, one per language: the artwork in static/og-image.svg filled
 * with the home page texts from messages/*.json.
 *
 * Writes og-image.{svg,png} (English), og-image-pl.* and og-image-uk.* to
 * static/. Run it after changing the artwork or one of the texts, and look at
 * the PNGs before committing them:
 *
 * CHROME=~/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell\
 * node --import @oxc-node/core/register scripts/generate-og-images.ts
 *
 * CHROME is any Chrome or Chromium binary. The repo has none, and resvg cannot
 * combine the Latin, Polish and Cyrillic files that Onest is split into.
 * ImageMagick (`magick` on PATH) then reduces each PNG to 256 colors, about a
 * quarter of its size.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const chrome = process.env['CHROME'] ?? '';
if (!chrome) throw new Error('Set CHROME to a Chrome or Chromium binary');

const CHIPS = ['signup', 'brokers', 'fifo', 'license'];
const CHIP_PADDING = 28;
const CHIP_GAP = 14;

const fontDir = resolve(root, 'node_modules/@fontsource/onest');
const fontCss = [400, 500, 600, 800, 900]
  .map((weight) => readFileSync(join(fontDir, `${String(weight)}.css`), 'utf8'))
  .join('\n')
  .replaceAll('url(./', `url(${pathToFileURL(fontDir).href}/`);
const artwork = readFileSync(resolve(root, 'static/og-image.svg'), 'utf8');

function textsFor(locale: string): Record<string, string> {
  const messages: unknown = JSON.parse(
    readFileSync(resolve(root, `messages/${locale}.json`), 'utf8'),
  );
  const values = new Map<string, unknown>(Object.entries(messages ?? {}));
  const text = (key: string): string => {
    const value = values.get(key);
    if (typeof value !== 'string')
      throw new Error(`messages/${locale}.json has no ${key}`);
    return value;
  };
  return {
    tagline: text('home_welcome'),
    summary: [1, 2, 3]
      .map((step) => text(`home_how_step${String(step)}_title`))
      .join(' · '),
    signup: text('home_why_nosignup_label'),
    brokers: 'IBKR · IBI · Schwab',
    fifo: text('home_feature_fifo_title'),
    license: `${text('home_why_oss_label')} · AGPL`,
  };
}

function setText(svg: string, id: string, text: string): string {
  const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  return svg.replace(
    new RegExp(`(<text id="${id}"[^>]*>)[^<]*`),
    (_, tag: string) => tag + escaped,
  );
}

function setAttribute(
  svg: string,
  id: string,
  name: string,
  value: number,
): string {
  return svg.replace(
    new RegExp(`(id="${id}"[^>]*? ${name}=")[^"]*`),
    (_, start: string) => start + String(value),
  );
}

const temp = mkdtempSync(join(tmpdir(), 'og-images-'));

function runChrome(body: string, ...args: string[]): string {
  const page = join(temp, 'page.html');
  writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><style>${fontCss} body{margin:0} svg{display:block}</style>${body}`,
  );
  return execFileSync(
    chrome,
    [
      '--headless',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      '--window-size=1280,640',
      '--virtual-time-budget=5000',
      ...args,
      pathToFileURL(page).href,
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  );
}

function measure(svg: string, ids: string[]): number[] {
  const dom = runChrome(
    `${svg}<output></output><script>
      document.fonts.ready.then(() => {
        document.querySelector('output').textContent = ${JSON.stringify(ids)}
          .map((id) => document.getElementById(id).getComputedTextLength())
          .join();
      });
    </script>`,
    '--dump-dom',
  );
  const widths = /<output>([^<]+)<\/output>/.exec(dom)?.[1]?.split(',');
  if (!widths) throw new Error('Chrome did not measure the texts');
  return widths.map(Number);
}

try {
  for (const locale of ['en', 'pl', 'uk']) {
    let svg = artwork;
    for (const [id, text] of Object.entries(textsFor(locale))) {
      svg = setText(svg, id, text);
    }

    let x = 80;
    for (const [i, textWidth] of measure(svg, CHIPS).entries()) {
      const id = CHIPS[i] ?? '';
      const width = Math.round(textWidth) + 2 * CHIP_PADDING;
      svg = setAttribute(svg, `${id}-chip`, 'x', x);
      svg = setAttribute(svg, `${id}-chip`, 'width', width);
      svg = setAttribute(svg, id, 'x', x + width / 2);
      x += width + CHIP_GAP;
    }

    const name = locale === 'en' ? 'og-image' : `og-image-${locale}`;
    const png = resolve(root, `static/${name}.png`);
    writeFileSync(resolve(root, `static/${name}.svg`), svg);
    runChrome(svg, `--screenshot=${png}`);
    execFileSync('magick', [
      png,
      '-strip',
      '-dither',
      'None',
      '-colors',
      '256',
      '-define',
      'png:compression-level=9',
      png,
    ]);
    console.log(`${name}.png (${String(readFileSync(png).length)} bytes)`);
  }
} finally {
  rmSync(temp, { recursive: true });
}
