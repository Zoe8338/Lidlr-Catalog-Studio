import type { Metadata } from 'next';
import { Outfit, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-outfit',
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-plus-jakarta',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-jetbrains-mono',
});

export const metadata: Metadata = {
  title: 'Lidlr Catalog Studio',
  description:
    'Generate multi-country retail flyer PDF product catalogs from the Lidlr API and export a ready-to-install Debian .deb desktop application.',
  openGraph: {
    title: 'Lidlr Catalog Studio',
    description:
      'Generate multi-country retail flyer PDF product catalogs from the Lidlr API and export a ready-to-install Debian .deb desktop application.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Lidlr Catalog Studio',
    description:
      'Generate multi-country retail flyer PDF product catalogs from the Lidlr API and export a ready-to-install Debian .deb desktop application.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body
        className="font-sans bg-slate-50 text-slate-900 antialiased selection:bg-[#0050AA]/15 selection:text-[#0050AA]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
