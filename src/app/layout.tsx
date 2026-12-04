import type { Metadata } from "next";
import localFont from "next/font/local";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { DemoClockProvider } from "@/lib/demo-clock";
import "./globals.css";

const pretendard = localFont({
  src: "./fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "400 600",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MatchDesk",
  description: "의료통역 요청 배정 관리 툴",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${pretendard.variable} h-full antialiased`}>
      <head>
        {/* Microsoft Clarity */}
        <script
          type="text/javascript"
          dangerouslySetInnerHTML={{
            __html: `(function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "zeypaw4lwb");`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <DemoClockProvider>
          <TooltipProvider>{children}</TooltipProvider>
        </DemoClockProvider>
        <Toaster />
      </body>
    </html>
  );
}
