import { SiteHeader } from '../components/site/site-header';
import { InstrumentHero } from '../components/site/instrument-hero';

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main>
        <InstrumentHero />
      </main>
    </>
  );
}
