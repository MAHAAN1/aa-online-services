import net from "node:net";
import path from "node:path";
const block = (status, publicMessage) =>
  Object.assign(new Error(publicMessage), { status, publicMessage });
const unavailable = () =>
  block(
    503,
    "Document scanning is temporarily unavailable. Your files were not submitted.",
  );

// Unix-domain sockets only: customer documents never leave the host for scanning.
// A scanner outage never silently falls back to accepting unscanned production uploads.
export async function scanDocument(bytes, env = process.env) {
  const address = env.CLAMAV_SOCKET_PATH;
  if (!address) {
    if (env.NODE_ENV === "production" || env.RENDER === "true")
      throw unavailable();
    return;
  }
  if (!path.isAbsolute(address)) throw unavailable();
  await new Promise((resolve, reject) => {
    const socket = net.createConnection({ path: address });
    let done = false,
      reply = "";
    const settle = (error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error);
      else resolve();
    };
    const timer = setTimeout(() => settle(unavailable()), 15000);
    timer.unref();
    socket.once("connect", () => {
      // INSTREAM's 4-byte frame length uses network byte order.
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(Buffer.from("zINSTREAM\0"));
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
    socket.on("data", (chunk) => {
      if (reply.length + chunk.length > 1024) return settle(unavailable());
      reply += chunk.toString("ascii");
      const end = reply.indexOf("\0");
      if (end === -1) return;
      const verdict = reply.slice(0, end);
      if (verdict === "stream: OK") return settle();
      if (/^stream: .+ FOUND$/.test(verdict))
        return settle(block(422, "The document did not pass the safety scan."));
      return settle(unavailable());
    });
    socket.once("error", () => settle(unavailable()));
    socket.once("end", () => settle(unavailable()));
    socket.once("close", () => settle(unavailable()));
  });
}
