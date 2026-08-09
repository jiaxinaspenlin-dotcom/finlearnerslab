/**
 * Renders FinLearnersLab's raster assets from their SVG sources.
 *
 * Uses the Chromium that Playwright already installs rather than adding a native
 * image dependency (sharp, librsvg) purely to convert two files. Run it after
 * editing `public/icon.svg`:
 *
 *   node scripts/generate-images.mjs
 *
 * Outputs are committed, so a normal install and build never need this script.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Renders arbitrary HTML at an exact size and writes a PNG. */
async function renderPng(page, { html, width, height, out }) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: "load" });
  const buffer = await page.screenshot({
    omitBackground: false,
    clip: { x: 0, y: 0, width, height },
  });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, buffer);
  console.log(`wrote ${out.replace(`${root}/`, "")} (${width}×${height})`);
}

const svg = await readFile(resolve(root, "public/icon.svg"), "utf8");

const page = await (await chromium.launch()).newPage();

// --- The app icon, at the size Ludwitt registration needs ------------------
for (const size of [512, 192, 180]) {
  await renderPng(page, {
    width: size,
    height: size,
    out: resolve(
      root,
      size === 512
        ? "public/icon-512.png"
        : size === 192
          ? "public/icon-192.png"
          : "src/app/apple-icon.png",
    ),
    html: `<!doctype html><html><body style="margin:0">
      <div style="width:${size}px;height:${size}px">${svg.replace(
        /width="512"\s+height="512"/,
        `width="${size}" height="${size}"`,
      )}</div>
    </body></html>`,
  });
}

// --- The social preview ----------------------------------------------------
await renderPng(page, {
  width: 1200,
  height: 630,
  out: resolve(root, "src/app/opengraph-image.png"),
  html: `<!doctype html><html><body style="margin:0">
    <div style="
      width:1200px;height:630px;background:#FBFAF7;
      display:flex;align-items:center;gap:56px;padding:0 88px;
      box-sizing:border-box;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;
      border-bottom:14px solid #0D6A6A;
    ">
      <div style="width:220px;height:220px;flex:none">${svg.replace(
        /width="512"\s+height="512"/,
        'width="220" height="220"',
      )}</div>
      <div style="display:flex;flex-direction:column;gap:18px">
        <div style="font-size:82px;font-weight:600;color:#16191C;letter-spacing:-2px">FinLearnersLab</div>
        <div style="font-size:40px;color:#16191C">Financial experiments for real life.</div>
        <div style="font-size:27px;color:#565D66;max-width:700px;line-height:1.35">
          Learn budgeting, emergency funds, debt, and compounding by testing
          decisions and seeing the tradeoffs.
        </div>
      </div>
    </div>
  </body></html>`,
});

await page.context().browser().close();
