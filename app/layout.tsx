import type { Metadata, Viewport } from 'next';
import { Manrope, Syne } from 'next/font/google';
import '../src/client/style.css';

const syne = Syne({
  subsets: ['latin'],
  weight: ['700', '800'],
  variable: '--font-syne',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  weight: ['600', '700', '800'],
  variable: '--font-manrope',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Crown Rush',
  icons: {
    icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1 8L.5 2.5 3 5 5 1.5 7 5 9.5 2.5 9 8z' fill='%23d4a84b' stroke='%231b2030' stroke-width='.4'/%3E%3C/svg%3E`,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#141820',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${syne.variable} ${manrope.variable}`}>
      <body
        style={
          {
            ['--font-display' as string]: `var(--font-syne), 'Trebuchet MS', sans-serif`,
            ['--font-ui' as string]: `var(--font-manrope), 'Segoe UI', system-ui, sans-serif`,
          } as React.CSSProperties
        }
      >
        {children}
      </body>
    </html>
  );
}
