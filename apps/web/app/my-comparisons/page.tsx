import { SiteFooter } from "../site-frame";
import { MyComparisons } from "./my-comparisons";

export const metadata = { title: "My comparisons", robots: { index: false, follow: false } };

export default function MyComparisonsPage() {
  return <div className="landing cw-home">
    <MyComparisons />
    <SiteFooter />
  </div>;
}
