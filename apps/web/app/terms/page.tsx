import Link from "next/link";
import { Contact, LegalPage, operator } from "../legal-page";

export const metadata = { title: "Terms of service", description: "How to use Kribwise for housing comparisons, listing imports and private groups." };

export default function TermsPage() {
  return <LegalPage
    summary="Kribwise helps you compare rental homes on your own or with others. You arrange viewings, agree rental terms and make payments directly with your chosen provider."
    sections={[
      ["service", "Using Kribwise", <>
        <p>The {operator} provides Kribwise. These terms apply when you use our website, including as a guest. Contact us at <Contact /> if you have questions or need help.</p>
        <p>You can browse and compare homes for free. An account lets you save preferences and use private groups. Our <Link href="/privacy">Privacy policy</Link> explains what happens to your information.</p>
      </>],
      ["listings", "Listings and comparisons", <>
        <p>Kribwise provides comparison tools. We don’t act as a letting agent, reserve properties, take deposits or enter into tenancy agreements on your behalf. Examples and demo votes illustrate how the tools work.</p>
        <p>Prices, availability, photos and journey times can change. Imported details may be incomplete or refer to a different room. Check the original listing, identity of the provider and tenancy agreement before making a commitment or sending money.</p>
        <p>Contract rent is weekly rent multiplied by the number of weeks. Totals that include bills use the amounts shown or entered. Deposits and other charges are separate unless expressly included. A group vote does not bind anyone to a tenancy.</p>
      </>],
      ["account", "Your account and device", <>
        <p>Use accurate information and keep your password and sign-in links private. Contact us if someone else may have gained access. Only use accounts you are authorised to use.</p>
        <p>Completed guest comparisons clear on closing or refreshing this tab. You can enable refresh recovery for an unfinished comparison. Signing in or creating an account can end the visit and does not transfer guest work. Sign in before starting if you want to keep your comparisons.</p>
        <p>When signed in, saved houses, preferences, comparisons and decisions are tied to your account. Only signed-in users can export or print personal comparisons through Kribwise. Download backups from <Link href="/my-comparisons">My comparisons</Link> and keep them private.</p>
      </>],
      ["groups", "Sharing with housemates", <>
        <p>Share invitation links only with intended members. Check photos, notes and journey details before sharing a comparison. Others in the group can see and copy that information.</p>
        <p>You keep your rights in content you contribute. You allow us to store, process and display it as needed to provide the features you choose. Only share material you have permission to use and respect other people’s privacy.</p>
      </>],
      ["conduct", "Acceptable use", <>
        <p>Use public listing links that you’re allowed to access. Don’t post fraudulent listings, impersonate people, harass others, distribute harmful content or attempt to access another person’s private group or account without permission.</p>
        <p>We may restrict access where reasonably necessary to protect users, investigate misuse or meet legal obligations. Contact <Contact /> to report a problem or ask us to review a restriction.</p>
      </>],
      ["responsibility", "Our responsibilities", <>
        <p>We aim to provide the service with reasonable care and skill. If something goes wrong, tell us what happened so we can investigate. External sites and housing providers have their own terms and are responsible for their own services.</p>
        <p>Nothing in these terms limits your statutory consumer rights or excludes liability that cannot lawfully be excluded, including liability for fraud or for death or personal injury caused by negligence.</p>
      </>],
      ["changes", "Changes and leaving", <>
        <p>We may update these terms to reflect changes to the service or the law. We’ll publish the updated terms here with a new date and give reasonable notice of material changes before they take effect where practicable.</p>
        <p>You can stop using Kribwise at any time. To request account deletion, contact <Contact />. Export any personal comparisons you want to keep and remove local copies separately on shared devices.</p>
      </>],
    ]} />;
}
