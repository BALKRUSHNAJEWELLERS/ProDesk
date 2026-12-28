import { route } from "@/server/api";
import { AppError, ForbiddenError } from "@/server/errors";
import { localDriver, verifyToken } from "@/server/storage/local";
import { readFile } from "node:fs/promises";

// Signed-URL endpoint for the LOCAL development storage driver only.
function claimsFor(request, method) {
  if (process.env.NODE_ENV === "production") throw new ForbiddenError();
  const claims = verifyToken(new URL(request.url).searchParams.get("t"));
  if (!claims || claims.m !== method) throw new ForbiddenError("Invalid or expired link");
  return claims;
}

export const PUT = route(async ({ request }) => {
  const c = claimsFor(request, "PUT");
  const body = Buffer.from(await request.arrayBuffer());
  if (body.length !== c.size)
    throw new AppError("Size does not match the declared size", { status: 400, code: "size_mismatch" });
  if (request.headers.get("content-type") !== c.ct)
    throw new AppError("Content type mismatch", { status: 400, code: "type_mismatch" });
  await localDriver.write(c.k, body);
  return new Response(null, { status: 200 });
});

export const GET = route(async ({ request }) => {
  const c = claimsFor(request, "GET");
  const bytes = await readFile(localDriver.path(c.k));
  return new Response(bytes, {
    headers: {
      "Content-Type": c.ct,
      "Content-Disposition": `${c.inl ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(c.fn)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
});
