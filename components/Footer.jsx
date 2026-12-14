"use client";

import { usePathname } from "next/navigation";

export default function Footer() {
  const pathname = usePathname();
  if (pathname?.startsWith("/call/")) return null;

  return (
    <footer className="relative z-10 w-full border-t border-white/10 py-12 mx-auto px-6 flex flex-wrap items-center justify-center text-stone-400">
      Made with ❤️ by Shubham
    </footer>
  );
}
