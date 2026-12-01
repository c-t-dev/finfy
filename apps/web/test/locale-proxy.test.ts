import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import proxy from "../proxy";

test("Portuguese login rewrite does not redirect back to itself when the proxy runs again", () => {
  const publicResponse = proxy(new NextRequest("http://localhost:3000/pt-br/sign-in"));
  assert.equal(publicResponse.status, 200);
  assert.equal(new URL(publicResponse.headers.get("x-middleware-rewrite")!).pathname, "/pt-BR/sign-in");
  const internalResponse = proxy(new NextRequest("http://localhost:3000/pt-BR/sign-in", {
    headers: { "x-next-intl-locale": "pt-BR" },
  }));
  assert.equal(internalResponse.status, 200);
  assert.equal(internalResponse.headers.get("location"), null);
  assert.equal(internalResponse.headers.get("x-middleware-next"), "1");
});

test("unresolved and mismatched locale headers still use normal public routing", () => {
  for (const locale of [undefined, "en", "invalid"]) {
    const response = proxy(new NextRequest("http://localhost:3000/pt-BR/sign-in", {
      headers: locale ? { "x-next-intl-locale": locale } : {},
    }));
    assert.equal(response.status, 307);
    assert.equal(new URL(response.headers.get("location")!).pathname, "/pt-br/sign-in");
  }
  assert.equal(proxy(new NextRequest("http://localhost:3000/en/sign-in")).status, 200);
});
