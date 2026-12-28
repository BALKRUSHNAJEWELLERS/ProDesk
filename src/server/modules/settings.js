import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { AppError } from "../errors";
import { PLATFORM_SETTINGS, SETTING_DEFAULTS } from "@/config/platform-settings";

const valueSchema = {
  boolean: () => z.boolean(),
  text: (s) => z.string().trim().max(s.max),
  email: (s) =>
    z
      .string()
      .trim()
      .toLowerCase()
      .max(s.max)
      .pipe(z.union([z.literal(""), z.email()])),
};
export const settingsPatch = z.strictObject(
  Object.fromEntries(
    Object.entries(PLATFORM_SETTINGS).map(([k, s]) => [k, valueSchema[s.type](s).optional()]),
  ),
);

/** Every platform setting, with defaults filled in. Pass a transaction client when inside a transaction. */
export async function getSettings(client = db()) {
  const rows = await client.platformSetting.findMany({ select: { key: true, value: true } });
  const saved = rows.filter((r) => r.key in SETTING_DEFAULTS).map((r) => [r.key, r.value]);
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(saved) };
}

export async function updateSettings(admin, input) {
  const before = await getSettings();
  const changed = Object.entries(input).filter(([k, v]) => v !== undefined && v !== before[k]);
  if (changed.length) {
    await db().$transaction(
      changed.map(([key, value]) =>
        db().platformSetting.upsert({
          where: { key },
          create: { key, value, updatedById: admin.user.id },
          update: { value, updatedById: admin.user.id },
        }),
      ),
    );
    await audit({
      action: "admin.settings_update",
      actorId: admin.user.id,
      resource: "platform-settings",
      meta: Object.fromEntries(changed.map(([k, to]) => [k, { from: before[k], to }])),
      ip: admin.ip,
      userAgent: admin.userAgent,
    });
  }
  return getSettings();
}

/** 403 with a plain explanation when a feature is switched off. */
export async function requireSetting(key, message) {
  if (!(await getSettings())[key]) throw new AppError(message, { status: 403, code: "switched_off" });
}
