import { connection } from 'next/server';
import logo from '@mike-eka/shared/assets/logo.svg';
import { PUBLIC } from '@/lib/published';
import { Studio } from '@/components/Studio';

export default async function Page() {
  if (PUBLIC) return <Studio />;
  await connection(); // whether the converter is running is only known now
  if (process.env.CONVERTER_URL) return <Studio />;
  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: '48px 24px', display: 'flex', flexDirection: 'column', gap: 20 }}>
      <img className="logo" src={logo.src} alt="Mike Eka" style={{ alignSelf: 'flex-start' }} />
      <h2>The studio’s converter isn’t running</h2>
      <p>If you haven’t set it up on this Mac yet, run this once in Terminal, from the mike-eka folder. It takes a few minutes.</p>
      <p><code>./backend/setup.sh</code></p>
      <p>Then stop and start Mike Eka again. If it’s already set up, the terminal running it says what went wrong.</p>
    </main>
  );
}
