import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = "https://intellect-docs-ai.vercel.app";
const TITLE = "AskMyDocs: RAG Chatbot for Cited Document Answers";
const DESCRIPTION =
  "A trustworthy RAG chatbot for PDFs and documents. Ask questions, get grounded answers with citations, and verify the exact source passages.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: "%s | AskMyDocs",
  },
  description: DESCRIPTION,
  applicationName: "AskMyDocs",
  keywords: [
    "RAG chatbot",
    "retrieval augmented generation",
    "AI document chatbot",
    "document Q&A",
    "chat with PDF",
    "PDF question answering",
    "grounded AI answers",
    "hybrid search",
    "pgvector",
    "reciprocal rank fusion",
    "Next.js",
    "Supabase",
    "Groq",
    "AI document assistant",
    "cited answers",
  ],
  category: "technology",
  authors: [{ name: "Ayush Singh Tomar", url: "https://ayush-s-tomar.vercel.app" }],
  creator: "Ayush Singh Tomar",
  alternates: { canonical: "/" },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
    siteName: "AskMyDocs",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#090d13",
  colorScheme: "dark",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "AskMyDocs",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  featureList: [
    "RAG document question answering",
    "Hybrid vector and full-text search",
    "Source citations and similarity scores",
    "Streaming AI answers",
  ],
  url: SITE_URL,
  description: DESCRIPTION,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  author: {
    "@type": "Person",
    name: "Ayush Singh Tomar",
    url: "https://ayush-s-tomar.vercel.app",
  },
  codeRepository: "https://github.com/ayush-s-tomar/intellect-docs-ai",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
          }}
        />
        {children}
      </body>
    </html>
  );
}
