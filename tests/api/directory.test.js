import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/server/db";
import { buildWhere, parseFilters, searchProfessionals } from "@/server/modules/professionals";
import { hashPassword } from "@/server/auth/password";
import { uniq } from "./helpers";

const run = process.env.RUN_DB_TESTS ? describe : describe.skip;
const tag = `dir${uniq()}`;

async function makePro({ name, profession, fee, city, languages, accepting = true, approved = true }) {
  const user = await db().user.create({
    data: {
      email: `${tag}-${uniq()}@example.com`,
      name,
      passwordHash: await hashPassword("correct-horse-battery-staple"),
      role: profession,
      status: "ACTIVE",
    },
  });
  const ws = await db().workspace.create({ data: { name } });
  const p = await db().professionalProfile.create({
    data: {
      userId: user.id,
      workspaceId: ws.id,
      slug: `${tag}-${uniq()}`,
      profession,
      city,
      languages,
      feeFrom: fee,
      acceptingClients: accepting,
      expertise: [`${tag}-gst`],
      isListed: true,
    },
  });
  if (approved)
    await db().verificationSubmission.create({
      data: { profileId: p.id, registrationBody: "X", registrationNumber: "N-1", status: "APPROVED" },
    });
  return p;
}

describe("parseFilters", () => {
  it("drops blank and invalid values instead of failing", () => {
    const { filters, values } = parseFilters({ q: " ", profession: "NOPE", feeMin: "abc", city: "Pune" });
    expect(values).toEqual({ city: "Pune" });
    expect(filters.page).toBe(1);
  });
  it("swaps an inverted fee range", () => {
    const { filters } = parseFilters({ feeMin: "5000", feeMax: "1000" });
    expect([filters.feeMin, filters.feeMax]).toEqual([1000, 5000]);
  });
  it("never lets a fee filter match advocates", () => {
    const w = buildWhere(parseFilters({ feeMax: "9999999" }).filters);
    expect(JSON.stringify(w)).toContain("ADVOCATE");
  });
});

run("directory search (database)", () => {
  beforeAll(async () => {
    await makePro({
      name: `${tag} Alpha`,
      profession: "CHARTERED_ACCOUNTANT",
      fee: 1000,
      city: "Pune",
      languages: ["Hindi"],
    });
    await makePro({
      name: `${tag} Beta`,
      profession: "TAX_CONSULTANT",
      fee: 3000,
      city: "Surat",
      languages: ["Gujarati"],
      accepting: false,
    });
    await makePro({
      name: `${tag} Lawyer`,
      profession: "ADVOCATE",
      fee: 500,
      city: "Pune",
      languages: ["Hindi"],
    });
    await makePro({
      name: `${tag} Unverified`,
      profession: "ACCOUNTANT",
      fee: 100,
      city: "Pune",
      languages: [],
      approved: false,
    });
  });
  const search = (raw) => searchProfessionals(parseFilters({ q: tag, ...raw }).filters);

  it("only returns verified professionals", async () => {
    const r = await search({});
    expect(r.items.map((i) => i.name).sort()).toEqual([`${tag} Alpha`, `${tag} Beta`, `${tag} Lawyer`]);
  });
  it("filters by language, city and availability", async () => {
    expect((await search({ language: "Gujarati" })).items.map((i) => i.name)).toEqual([`${tag} Beta`]);
    expect((await search({ city: "pune" })).total).toBe(2);
    expect((await search({ available: "1" })).items.some((i) => i.name.endsWith("Beta"))).toBe(false);
  });
  it("fee filters and sorts exclude advocates, so their hidden fee cannot be inferred", async () => {
    const r = await search({ feeMax: "800" });
    expect(r.items).toEqual([]); // advocate's 500 must not match
    const sorted = await search({ sort: "fee_low" });
    expect(sorted.items.map((i) => i.feeFrom)).toEqual([1000, 3000]);
  });
  it("hides advocate fees in the response and paginates", async () => {
    const all = await search({});
    expect(all.items.find((i) => i.name.endsWith("Lawyer")).feeFrom).toBeNull();
    const p = await search({ pageSize: "2", page: "2" });
    expect([p.page, p.pageCount, p.items.length]).toEqual([2, 2, 1]);
  });
  it("matches expertise tags", async () => {
    expect((await searchProfessionals(parseFilters({ expertise: `${tag}-gst` }).filters)).total).toBe(3);
  });
});
