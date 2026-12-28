import { ImageResponse } from "next/og";
import { site } from "@/config/site";

export const alt = site.name;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Default social-share card for every page without its own image.
export default function OpengraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        background: "#0b1f4b",
        color: "white",
      }}
    >
      <div style={{ fontSize: 40, color: "#bae0fd" }}>{site.name}</div>
      <div style={{ fontSize: 68, fontWeight: 700, marginTop: 24, lineHeight: 1.1 }}>{site.tagline}</div>
    </div>,
    size,
  );
}
