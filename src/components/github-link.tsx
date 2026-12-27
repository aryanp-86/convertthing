"use client";

import type { ReactNode } from "react";
import { log, track } from "@/lib/analytics";

const HREF = "https://github.com/aryanp-86/convertthing";

export function GithubLink({ children }: { children: ReactNode }) {
  const onClick = () => {
    const properties = { href: HREF };
    track("github_clicked", properties);
    log.info("github clicked", properties);
  };

  return (
    <a className="corner badge" href={HREF} target="_blank" rel="noopener noreferrer" aria-label="convertthing on GitHub" onClick={onClick}>
      {children}
    </a>
  );
}
