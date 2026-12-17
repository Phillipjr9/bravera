import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { ARTICLES, CITIES, PAGES } from "../src/data/site.js";

const SOURCE_ROOT = path.resolve("src");
const SPECIAL_ROUTES = new Set([
  "/",
  "/login",
  "/signup",
  "/preview",
  "/support",
  "/news-and-blog",
  "/locations",
  "/digital-services/zelle",
  "/digital-services/card-management",
  "/personal/personal-credit-cards",
  "/dashboards",
  "/admin",
]);
const DASHBOARD_TYPES = new Set([
  "checking",
  "savings",
  "business",
  "loans",
  "mortgages",
  "credit-cards",
  "private-banking",
]);

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    return /\.[jt]sx?$/.test(entry.name) ? [fullPath] : [];
  });
}

function isKnownRoute(route: string): boolean {
  if (SPECIAL_ROUTES.has(route)) return true;
  if (PAGES.some((page) => page.slug === route)) return true;
  if (CITIES.some((city) => `/${city.slug}` === route)) return true;
  if (route.startsWith("/articles/")) {
    return ARTICLES.some((article) => `/articles/${article.slug}` === route);
  }
  if (route.startsWith("/dashboards/")) {
    return DASHBOARD_TYPES.has(route.slice("/dashboards/".length));
  }
  return false;
}

test("literal internal navigation targets resolve to a registered route", () => {
  const unresolved: string[] = [];
  const found = new Set<string>();
  const linkPattern = /\b(?:to|href)\s*(?:=|:)\s*["'](\/[\w./-]+)(?:[?#][^"']*)?["']/g;
  const assetPattern = /\.(?:png|jpe?g|svg|webp|pdf|woff2?|css|js)$/i;

  for (const file of sourceFiles(SOURCE_ROOT)) {
    const contents = readFileSync(file, "utf8");
    for (const match of contents.matchAll(linkPattern)) {
      const route = match[1];
      if (assetPattern.test(route) || /^\/(?:images|fonts|assets)\//.test(route)) continue;
      found.add(route);
      if (!isKnownRoute(route)) unresolved.push(`${path.relative(process.cwd(), file)}: ${route}`);
    }
  }

  assert.ok(found.size > 0, "Expected to scan at least one internal link");
  assert.deepEqual(unresolved, [], `Unresolved internal route targets:\n${unresolved.join("\n")}`);
});
