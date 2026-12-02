import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveApiBase } from "../src/lib/api-endpoint.js";

test("preview without a dedicated API is denied instead of using the production API", () => {
  assert.equal(resolveApiBase({ mode: "preview", productionUrl: "https://api.example.com/api" }), "");
});

test("preview cannot use the live Render service or a configured production hostname", () => {
  for (const previewUrl of [
    "https://aanda-online-services.onrender.com/api",
    "https://aanda-online-services.onrender.com.:443/API",
    "https://api.example.com:8443/test-api",
  ]) {
    assert.equal(resolveApiBase({ mode: "preview", previewUrl, productionUrl: "https://api.example.com/api" }), "");
  }
});

test("the isolated HTTPS preview URL is normalized, and unsafe URLs are denied", () => {
  const mode = "preview";
  assert.equal(resolveApiBase({ mode, previewUrl: "https://qa.example.net/api/" }), "https://qa.example.net/api");
  for (const previewUrl of ["https://user@qa.example.net/", "http://qa.example.net", "https://qa.example.net/?x=1", "internal/api"]) {
    assert.equal(resolveApiBase({ mode, previewUrl }), "");
  }
});

test("dev and production use their intended API roots", () => {
  assert.equal(resolveApiBase({ dev: true }), "http://127.0.0.1:5000/api");
  assert.equal(resolveApiBase({ mode: "production", productionUrl: "https://api.example.com/" }), "https://api.example.com/api");
});
