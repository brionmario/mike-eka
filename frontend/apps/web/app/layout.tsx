import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import '@mike-eka/shared/party.css';

export const metadata: Metadata = {
  title: 'Mike Eka: Sinhala karaoke for your party',
  description: 'Pick songs, line up the singers and pass the mic. Sinhala karaoke with big lyrics and chords.',
};
export const viewport: Viewport = { themeColor: '#2B1038' };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body suppressHydrationWarning>{children}</body></html>;
}
