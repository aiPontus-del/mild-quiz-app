import './globals.css';
import { BRAND, C } from '@/lib/brand';

export const metadata = {
  title: BRAND.name,
  description: 'Livequiz på storbilden. Gå med från mobilen, utan inloggning.',
};

export const viewport = { themeColor: C.ground };

export default function RootLayout({ children }) {
  return (
    <html lang="sv">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bowlby+One&family=Figtree:wght@400;500;600;700;800;900&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
