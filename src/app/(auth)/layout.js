import { Logo } from "@/components/layout/Logo";

export default function AuthLayout({ children }) {
  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-navy-900 p-10 text-white md:flex">
        <Logo light />
        <div>
          <p className="font-display text-3xl leading-snug">
            Your documents, deadlines and clients, in one calm place.
          </p>
          <p className="mt-3 text-sm text-sky-200">Private by default. Verified professionals.</p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm animate-rise">{children}</div>
      </div>
    </main>
  );
}
