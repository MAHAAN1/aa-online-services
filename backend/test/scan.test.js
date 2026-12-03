import { test } from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { Duplex } from "node:stream";
import { scanDocument } from "../src/security/scan.js";
const file = Buffer.from("ordinary synthetic fixture");
test("production uploading fails closed when private scanning is not configured", async () => {
  await assert.rejects(scanDocument(file, { NODE_ENV: "production" }), {
    status: 503,
  });
  await assert.rejects(
    scanDocument(file, {
      NODE_ENV: "production",
      CLAMAV_SOCKET_PATH: "not-a-local-path",
    }),
    { status: 503 },
  );
});
test("the private scanner protocol accepts only explicit clean replies", async (t) => {
  let verdict = "stream: OK",
    framed = 0;
  t.mock.method(net, "createConnection", (options) => {
    assert.deepEqual(options, { path: "/test/isolated-scanner" });
    let parts = [];
    const s = new Duplex({
      read() {},
      write(chunk, _enc, cb) {
        parts.push(Buffer.from(chunk));
        cb();
        if (parts.length === 4) {
          assert.deepEqual(parts[0], Buffer.from("zINSTREAM\0"));
          assert.equal(parts[1].readUInt32BE(), file.length);
          assert.deepEqual(parts[2], file);
          assert.deepEqual(parts[3], Buffer.alloc(4));
          framed++;
          this.push(Buffer.from(verdict + "\0"));
        }
      },
    });
    queueMicrotask(() => s.emit("connect"));
    return s;
  });
  const settings = {
    NODE_ENV: "production",
    CLAMAV_SOCKET_PATH: "/test/isolated-scanner",
  };
  await scanDocument(file, settings);
  verdict = "stream: fixture FOUND";
  await assert.rejects(scanDocument(file, settings), { status: 422 });
  verdict = "stream: ERROR";
  await assert.rejects(scanDocument(file, settings), { status: 503 });
  assert.equal(framed, 3);
});
