import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@mike-eka/shared/party.css';
import './studio.css';

export const metadata: Metadata = { title: 'Mike Eka studio' };
export const viewport: Viewport = { themeColor: '#2B1038' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
