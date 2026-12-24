#!/usr/bin/env node
/**
 * Wahb Release Guide PDF Renderer
 *
 * Reusable A4 print-editorial PDF renderer for `docs/release-guides/`.
 * Uses Playwright Chromium (from Feed-Lab or Platform-Console) with local
 * font loading, full image decode waiting, and exact CSS `@page` sizing.
 *
 * Usage:
 *   node docs/release-guides/render-pdf.mjs <input.html> <output.pdf>
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const [, , inputArg, outputArg] = process.argv;

if (!inputArg || !outputArg) {
  console.error(
    "Usage: node docs/release-guides/render-pdf.mjs <input.html> <output.pdf>"
  );
  process.exit(1);
}

const inputPath = path.resolve(inputArg);
const outputPath = path.resolve(outputArg);

if (!fs.existsSync(inputPath)) {
  console.error(`Input HTML not found: ${inputPath}`);
  process.exit(1);
}

const repoRoot = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const requireFromRepo = createRequire(import.meta.url);

function loadPlaywright() {
  const candidates = [
    path.join(repoRoot, "Feed-Lab/node_modules/playwright"),
    path.join(repoRoot, "Platform-Console/node_modules/playwright"),
    path.join(repoRoot, "Wahb-Platform/node_modules/playwright"),
    "playwright",
  ];

  for (const candidate of candidates) {
    try {
      return requireFromRepo(candidate);
    } catch {
      // try next candidate
    }
  }
  throw new Error(
    "Could not resolve Playwright. Install playwright in Feed-Lab or Platform-Console."
  );
}

async function main() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      deviceScaleFactor: 2,
      viewport: { width: 1240, height: 1754 },
    });
    const page = await context.newPage();

    const fileUrl = pathToFileURL(inputPath).href;
    await page.goto(fileUrl, { waitUntil: "networkidle" });

    // Ensure all local @font-face fonts and embedded images are decoded before PDF capture.
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      const images = Array.from(document.querySelectorAll("img"));
      await Promise.all(
        images.map(async (img) => {
          if (!img.complete) {
            await new Promise((resolve) => {
              img.addEventListener("load", resolve, { once: true });
              img.addEventListener("error", resolve, { once: true });
            });
          }
          if (typeof img.decode === "function") {
            try {
              await img.decode();
            } catch {
              // ignore decode errors on already-loaded assets
            }
          }
        })
      );
    });

    await page.emulateMedia({ media: "print" });

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    await page.pdf({
      path: outputPath,
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0mm", right: "0mm", bottom: "0mm", left: "0mm" },
    });

    const stats = fs.statSync(outputPath);
    console.log(
      `Rendered PDF: ${outputPath} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
