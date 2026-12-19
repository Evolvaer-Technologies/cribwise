import type { ReactNode } from "react";
import { RecentHomes } from "./discovery";

export default function HomesLayout({ children }: { children: ReactNode }) {
  return <RecentHomes>{children}</RecentHomes>;
}
