import net from "node:net";
import { afterAll, beforeAll, expect, it } from "vitest";
import { deliverMail, outbox, sendMail } from "@/server/mail";
import { notificationEmail } from "@/server/email-template";

// A tiny SMTP server, so the real client is exercised end to end
const received = [];
let server;
beforeAll(async () => {
  server = net.createServer((socket) => {
    let data = null;
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (let i; (i = buffer.indexOf("\r\n")) >= 0;) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (data) {
          if (line === ".") {
            received.push(data.join("\n"));
            data = null;
            socket.write("250 ok\r\n");
          } else data.push(line);
        } else if (/^DATA/i.test(line)) {
          data = [];
          socket.write("354 go\r\n");
        } else if (/^RCPT.*refused@/i.test(line)) socket.write("550 no such user\r\n");
        else socket.write("250 ok\r\n");
      }
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  process.env.DATABASE_URL ??= "postgresql://x";
  process.env.SESSION_SECRET ??= "x".repeat(40);
  process.env.APP_URL = "http://localhost:3000";
  process.env.SMTP_URL = `smtp://127.0.0.1:${server.address().port}?ignoreTLS=true`;
  process.env.MAIL_FROM = "ProDesk <no-reply@example.com>";
});
afterAll(() => server.close());

const user = { name: "Asha <script>", email: "asha@example.com" };
const n = {
  title: "Moved: <img src=x>\r\nBcc: evil@example.com",
  body: "A & B",
  link: "/pro/appointments/1",
};

it("sends through SMTP, with typed text escaped and no extra headers", async () => {
  const mail = notificationEmail(user, n);
  expect(mail.html).not.toContain("<img");
  expect(mail.html).not.toContain("<script>");
  expect(mail.text).toContain("http://localhost:3000/pro/settings#notifications");
  await deliverMail(mail);
  expect(received).toHaveLength(1);
  const headers = received[0].split("\n\n")[0];
  expect(headers).toContain("To: asha@example.com");
  expect(headers).not.toMatch(/^Bcc:/im);
  expect(outbox).toHaveLength(0);
});
it("reports a refused address, but never to the person signing up", async () => {
  const mail = { to: "refused@example.com", subject: "x", text: "x" };
  await expect(deliverMail(mail)).rejects.toThrow();
  expect(() => sendMail(mail)).not.toThrow();
});
