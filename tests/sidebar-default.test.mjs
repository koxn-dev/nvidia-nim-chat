import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("index.html");
const app = read("app.js");
const css = read("style.css");

test("the sidebar starts closed with an accurate accessible control state", () => {
  assert.match(html, /<div class="app-shell sidebar-collapsed" id="appShell">/);
  assert.match(html, /id="mobileMenu"[^>]*aria-expanded="false"/);
  assert.match(html, /id="mobileMenu"[^>]*aria-label="サイドバーを開く"/);
});

test("sidebar state remains closed across responsive layout changes", () => {
  assert.match(app, /let sidebarWasMobile=window\.matchMedia\('\(max-width: 760px\)'\)\.matches/);
  assert.match(app, /if\(mobile===sidebarWasMobile\)return/);
  assert.match(app, /sidebarToggle\.setAttribute\('aria-expanded','false'\)/);
  assert.match(app, /if\(event\.key==='Escape'\)\{\s*setSidebarState\(false\)/);
  assert.match(app, /!event\.target\.closest\('#mobileMenu'\)\)setSidebarState\(false\)/);
});

test("Canvas keeps its own column when the desktop sidebar is collapsed", () => {
  assert.match(css, /\.app-shell\.sidebar-collapsed\.canvas-open\s*\{[^}]*grid-template-columns:0 minmax\(0,1fr\) minmax\(340px,min\(44vw,680px\)\)!important/s);
  assert.match(css, /\.app-shell\.sidebar-collapsed\.canvas-open\s*\{[^}]*grid-template-columns:0 minmax\(300px,1fr\) minmax\(320px,40vw\)!important/s);
});
