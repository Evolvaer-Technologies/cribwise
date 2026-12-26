import Image from "next/image";
import type { ReactNode } from "react";
import "./account.css";

export function AccountFrame({ children }: { children: ReactNode }) {
  return (
    <div className="signup">
      <div className="signup-cover">
        <Image src="/landing/moving-day.webp" alt="" fill sizes="(max-width: 800px) 100vw, 50vw" preload />
        <div className="signup-caption" aria-hidden="true">
          Compare homes.<br /><span>Decide together.</span>
        </div>
      </div>
      <section className="signup-panel" aria-labelledby="signup-title">
        {children}
      </section>
    </div>
  );
}
