import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { directPathToHash, type HashPathLocation } from "../src/utils/hashPathFallback.js";

function location(pathname: string, search = "", hash = "", protocol = "https:"): HashPathLocation {
  return { protocol, pathname, search, hash };
}

test("direct frontend paths become equivalent hash routes", () => {
  assert.equal(directPathToHash(location("/admin")), "/#/admin");
  assert.equal(directPathToHash(location("/admin/")), "/#/admin");
  assert.equal(
    directPathToHash(location("/dashboards/checking", "?sheet=cards")),
    "/#/dashboards/checking?sheet=cards",
  );
  assert.equal(directPathToHash(location("/not-a-page")), "/#/not-a-page");
  assert.equal(directPathToHash(location("/admin", "", "", "http:")), "/#/admin");
});

test("existing hash routes, the root, static files, APIs, and non-web URLs are unchanged", () => {
  for (const value of [
    location("/"),
    location("/", "", "#/admin"),
    location("/index.html"),
    location("/api"),
    location("/api/staff/users"),
    location("/assets/application.js"),
    location("/images/mobile/menu-logo.png"),
    location("/fonts/bravera.woff2"),
    location("/favicon.ico"),
    location("/admin", "", "", "file:"),
  ]) {
    assert.equal(directPathToHash(value), null, JSON.stringify(value));
  }
});

test("the Vercel fallback serves frontend paths without capturing APIs or static files", () => {
  const config = JSON.parse(readFileSync("vercel.json", "utf8")) as {
    rewrites?: Array<{ source: string; destination: string }>;
  };
  const fallback = config.rewrites?.find((rewrite) => rewrite.destination === "/index.html");
  assert.ok(fallback, "Expected an index.html fallback rewrite");
  const matcher = new RegExp(`^${fallback.source}$`);

  for (const pathname of ["/", "/admin", "/dashboards/checking", "/articles/example"]) {
    assert.equal(matcher.test(pathname), true, pathname);
  }
  for (const pathname of [
    "/api",
    "/api/staff/users",
    "/assets/application.js",
    "/images/mobile/menu-logo.png",
    "/fonts/bravera.woff2",
    "/favicon.ico",
  ]) {
    assert.equal(matcher.test(pathname), false, pathname);
  }
});
