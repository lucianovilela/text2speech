import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'https://SEU-DOMINIO.com';
const GA_ID = process.env.NEXT_PUBLIC_GA_ID;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0078d4',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Leitor de Texto em Voz Alta Online Grátis (PT-BR)',
  description:
    'Converta texto em voz natural em português grátis no navegador. Salve as últimas 20 mensagens para repetir com 1 clique e use dicionário automático de abreviações (vc, tmb, ts).',
  keywords: [
    'leitor de texto em voz alta',
    'text to speech português',
    'texto para voz online grátis',
    'sintetizador de voz navegador',
    'comunicação alternativa',
    'acessibilidade vocal',
  ],
  robots: {
    index: true,
    follow: true,
  },
  authors: [{ name: 'Leitor em Voz Alta' }],
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    siteName: 'Leitor em Voz Alta',
    title: 'Leitor de Texto em Voz Alta Online Grátis | PT-BR',
    description:
      'Transforme texto em fala natural direto no navegador, com histórico local das últimas 20 mensagens e dicionário inteligente de abreviações.',
    url: '/',
    images: ['/preview-leitor-voz.png'],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Leitor de Texto em Voz Alta Online Grátis | PT-BR',
    description:
      'Fale textos no navegador com vozes em português, repita mensagens salvas com um clique e expanda abreviações automaticamente.',
    images: ['/preview-leitor-voz.png'],
  },
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Leitor de Texto em Voz Alta',
  description:
    'Ferramenta gratuita no navegador para converter texto em voz em português, com histórico das 20 últimas mensagens e dicionário de abreviações.',
  applicationCategory: 'UtilitiesApplication',
  operatingSystem: 'Web',
  inLanguage: 'pt-BR',
  isAccessibleForFree: true,
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'BRL',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {GA_ID ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
              strategy="afterInteractive"
            />
            <Script id="google-analytics" strategy="afterInteractive">
              {`
                window.dataLayer = window.dataLayer || [];
                function gtag(){dataLayer.push(arguments);}
                gtag('js', new Date());
                gtag('config', '${GA_ID}');
              `}
            </Script>
          </>
        ) : null}
        {children}
      </body>
    </html>
  );
}
