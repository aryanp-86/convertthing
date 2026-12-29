import type { Metadata, Viewport } from "next";
import { Rethink_Sans, Special_Elite } from "next/font/google";
import { Analytics } from "@vercel/analytics/react";
import { THEME_COLOR } from "@/lib/theme-color";
import "./globals.css";

const rethink = Rethink_Sans({
  subsets: ["latin"],
  variable: "--font-rethink",
  display: "swap",
});

const typewriter = Special_Elite({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-typewriter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ConvertThing",
  description:
    "Hand your file to Gon at the front desk and swap it into the format you need.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
    { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${rethink.variable} ${typewriter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var m=localStorage.getItem("mode");if(m==="dark"||m==="light"){var d=document.documentElement;d.dataset.mode=m;var f=function(){var c=d.dataset.mode==="dark"?"${THEME_COLOR.dark}":"${THEME_COLOR.light}";var t=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<t.length;i++)t[i].setAttribute("content",c)};f();document.addEventListener("DOMContentLoaded",f);new MutationObserver(f).observe(document.head,{childList:true})}}catch(e){}})()`,
          }}
        />
      </head>
      <body>
        {children}
        {process.env.NODE_ENV === "production" && <Analytics />}
      </body>
    </html>
  );
}
