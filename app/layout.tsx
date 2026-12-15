import type { Metadata, Viewport } from 'next';
import '../src/client/style.css';

export const metadata: Metadata = {
  title: 'Crown Rush',
  icons: {
    icon: `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'%3E%3Cpath d='M1 8L.5 2.5 3 5 5 1.5 7 5 9.5 2.5 9 8z' fill='%23ffd34d' stroke='%231a1f2e' stroke-width='.4'/%3E%3C/svg%3E`,
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#14172b',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
