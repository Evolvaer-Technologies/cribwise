import { SiteFooter } from "../site-frame";
import { RentPreview } from "../rent-preview";
import { sampleComparisons } from "../../lib/demo-comparison";
import { MyComparisons } from "./my-comparisons";

export const metadata = { title: "My comparisons", robots: { index: false, follow: false } };

export default function MyComparisonsPage() {
  const homes = sampleComparisons[0].options.map(home => ({
    name: home.displayName,
    rent: home.rent!.amount,
    weeks: home.contractWeeks!,
    photo: home.gallery![0].url,
  }));
  return <div className="landing cw-home">
    <MyComparisons example={<RentPreview homes={homes} />} />
    <SiteFooter />
  </div>;
}
