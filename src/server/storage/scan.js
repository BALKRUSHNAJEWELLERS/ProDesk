import "server-only";
import net from "node:net";
import { env } from "../env";
import { logger } from "../logger";
import { AppError } from "../errors";

const TIMEOUT_MS = 60_000;

export const scannerConfigured = () => Boolean(env().CLAMAV_HOST);

/** Speak clamd's INSTREAM protocol: pieces with a length in front, then an empty piece. Returns its answer. */
async function askClamd(chunks) {
  const { CLAMAV_HOST: host, CLAMAV_PORT: port = 3310 } = env();
  const socket = net.connect({ host, port });
  socket.setTimeout(TIMEOUT_MS, () => socket.destroy(new Error("clamd did not answer in time")));
  const answer = new Promise((resolve, reject) => {
    let text = "";
    socket.on("data", (d) => (text += d));
    socket.on("end", () => resolve(text.replaceAll("\0", "").trim()));
    socket.on("error", reject);
    socket.on("close", () => reject(new Error("clamd closed the connection")));
  });
  answer.catch(() => {}); // reported below, also when sending fails first
  const send = (data) =>
    new Promise((resolve, reject) => socket.write(data, (err) => (err ? reject(err) : resolve())));
  try {
    await send("zINSTREAM\0");
    for await (const chunk of chunks) {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(chunk.length);
      if (chunk.length) await send(Buffer.concat([size, chunk]));
    }
    await send(Buffer.alloc(4));
    return await answer;
  } finally {
    socket.destroy();
  }
}

/**
 * Is this file free of known malware? True without a scanner (development). When a scanner is set up but cannot
 * answer, the upload is refused for now: an unchecked file must never become available.
 */
export async function isClean(chunks) {
  if (!scannerConfigured()) return true;
  let answer;
  try {
    answer = await askClamd(chunks);
  } catch (err) {
    logger.error("virus scan failed", { err });
  }
  if (answer?.endsWith("OK")) return true;
  if (answer?.endsWith("FOUND")) {
    logger.warn("malware found in an upload", { signature: answer.slice(0, 200) });
    return false;
  }
  if (answer) logger.error("virus scan failed", { answer: answer.slice(0, 200) });
  throw new AppError("The file could not be checked for viruses. Please try again in a few minutes.", {
    status: 503,
    code: "scan_unavailable",
  });
}
