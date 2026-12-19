import type { Metadata, Viewport } from 'next';
import { Archivo, Grenze } from 'next/font/google';
import { CROWN } from '../src/client/icons';
import { Palette, cssVars } from '../src/client/tokens';
import '../src/client/style.css';

/* Display voice: a roman/blackletter hybrid for titles, banners and primary actions. */
const grenze = Grenze({
  subsets: ['latin'],
  weight: ['800', '900'],
  variable: '--font-grenze',
  display: 'swap',
});

/* Reading voice: a high x-height grotesque with a width axis and fixed-width numerals. */
const archivo = Archivo({
  subsets: ['latin'],
  axes: ['wdth'],
  variable: '--font-archivo',
  display: 'swap',
});

const favicon = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${CROWN.viewBox}'><path d='${CROWN.body}${CROWN.balls}' fill='${Palette.crown}' stroke='${Palette.ink}' stroke-width='.18' stroke-linejoin='round'/></svg>`;

export const metadata: Metadata = {
  title: 'Crown Rush',
  icons: { icon: `data:image/svg+xml,${encodeURIComponent(favicon)}` },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: Palette.surfaceRaised,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${grenze.variable} ${archivo.variable}`}>
      <head>
        {/* The style guide (src/client/tokens.ts) as custom properties — the stylesheet reads nothing else. */}
        <style id="tokens" dangerouslySetInnerHTML={{ __html: `:root{${cssVars()}}` }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
