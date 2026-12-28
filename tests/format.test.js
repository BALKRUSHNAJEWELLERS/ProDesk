import { describe, it, expect } from "vitest";
import { excerpt, formatFee, formatLocation, professionLabel } from "@/lib/format";

describe("format helpers", () => {
  it("formats fees in Indian grouping and hides missing fees", () => {
    expect(formatFee(150000)).toBe("From ₹1,50,000");
    expect(formatFee(null)).toBeNull();
  });
  it("labels professions and locations", () => {
    expect(professionLabel("COMPANY_SECRETARY")).toBe("Company Secretary");
    expect(formatLocation({ city: "Pune", state: null })).toBe("Pune");
  });
  it("trims meta descriptions on a word boundary", () => {
    const out = excerpt("word ".repeat(100), 40);
    expect(out.length).toBeLessThanOrEqual(41);
    expect(out.endsWith("…")).toBe(true);
  });
});
