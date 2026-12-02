export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[1280px] flex-col justify-center px-6 py-24 sm:px-10 lg:px-14">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-ivory/70">
        SitePulse · Vercuno
      </p>
      <h1 className="mt-6 font-serif text-[clamp(3rem,7.2vw,7.5rem)] leading-[0.94]">
        Every website has a pulse.
        <br />
        Find yours.
      </h1>
      <p className="mt-8 max-w-xl text-base text-ivory/80">
        Application shell only. The audit form, live report and instrument visuals arrive in
        upcoming work packages.
      </p>
    </main>
  );
}
