import { Inter, Fraunces } from "next/font/google";
import { site, siteUrl } from "@/config/site";
import { PwaRoot } from "@/components/pwa/PwaRoot";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"] });

export const metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: site.name, template: `%s | ${site.name}` },
  description: site.description,
  applicationName: site.name,
  openGraph: { type: "website", siteName: site.name, locale: "en_IN" },
  appleWebApp: { capable: true, title: site.name, statusBarStyle: "default" },
  formatDetection: { telephone: false },
  twitter: { card: "summary_large_image" },
};

// "cover": the installed app may draw under the phone's rounded corners; see the safe-area padding in the layout
export const viewport = { themeColor: "#0b1f4b", viewportFit: "cover" };

// The browser offers installation once, sometimes before our scripts run, so the offer is kept for them
const KEEP_INSTALL_OFFER = `addEventListener("beforeinstallprompt",e=>{e.preventDefault();window.installOffer=e;dispatchEvent(new Event("installoffer"))})`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body className="min-h-dvh">
        <script dangerouslySetInnerHTML={{ __html: KEEP_INSTALL_OFFER }} />
        {children}
        <PwaRoot />
      </body>
    </html>
  );
}
