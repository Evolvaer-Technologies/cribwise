import { Requests } from "./requests";
import Link from "next/link";
import { Contact, LegalPage, operator } from "../legal-page";

export const metadata = { title: "Privacy policy", description: "How Kribwise uses account information, listings, saved comparisons and private group data." };

export default function PrivacyPage() {
  return <LegalPage privacy
    summary="As a guest, you can compare homes without an account. Completed guest comparisons clear when you close or refresh this tab. You can opt into refresh recovery for an unfinished comparison. Sign in before you start to save comparisons to your account and export them."
    sections={[
      ["contact", "Who handles your data", <>
        <p>The {operator} operates Kribwise and is the controller of the personal information used to provide the service. For privacy questions or requests, contact <Contact />.</p>
        <Requests />
      </>],
      ["account", "Accounts and social sign-in", <>
        <p>If you register by email, Supabase Auth handles your email address and password. If you choose Google, Apple or Facebook (Meta), the provider sends Supabase an account identifier, your email address and basic profile information such as your name and profile photo, where available.</p>
        <p>We use this information to identify your account, sign you in and maintain your session. Supabase stores your account record. We don’t request access to your Gmail messages or Google Drive files, sell your Google data or use it for advertising.</p>
        <p>Area suggestions use Photon. Your browser sends the place name you type after a short pause and may look up selected names to position map pins. OpenStreetMap receives requests for the map tiles you view. Both services receive your IP address. Search for a city or neighbourhood rather than a private address.</p>
        <p>When you save preferences while signed in, Supabase stores your chosen areas, weekly budget, display name, optional profile label and visibility choices with your account. You can change them in <Link href="/profile">Preferences</Link>.</p>
      </>],
      ["browser", "Guest visits and account storage", <>
        <p><strong>Browsing as a guest.</strong> Kribwise keeps your comparisons, notes, choices, shortlist and preferences in memory during your visit. By default, we don’t write them to browser storage or your account. Closing the tab, reloading the page or leaving for sign-in can end your session. Guest work does not transfer to an account.</p>
        <p><strong>Optional refresh recovery.</strong> If you turn on “Keep progress after refresh”, this tab stores one unfinished new comparison in browser session storage, including entered details, notes, links and photo URLs. This works for guests and signed-in users. Turn it off, discard the draft, complete the comparison or switch accounts to clear the copy. Avoid enabling it on shared devices. Browsers may restore tabs after closing.</p>
        <p><strong>Signed in.</strong> Supabase stores your saved comparisons, photos or photo links, notes, decisions, saved homes and shortlisted IDs against your account. Sign in on another device to access them. Remove individual comparisons in <Link href="/my-comparisons">My comparisons</Link>. Only signed-in users can export or print comparisons through Kribwise. Files you download remain on your device until you delete them.</p>
        <p><strong>Community.</strong> Supabase stores live posts, photos, comments, revisions, reactions and bookmarks with your account. Public contributions can be read without signing in. Group discussions are restricted to current members. Posting anonymously hides your alias from readers, but the contribution is still linked to your account. Drafts and bookmarks are private. Deleting a contribution clears its text, earlier versions and photos and hides the replies below it.</p>
        <p><strong>Community attachments and safety.</strong> Property photos may be reviewed; utility bills, contracts and supporting documents remain private by default and are not published as Property Passport evidence. Uploaded file metadata is limited to approved types and sizes. We remove metadata where supported and review for personal information. Anonymous display does not prevent moderation or abuse controls, and internal account associations are retained for review and appeals.</p>
        <p><strong>Community preferences.</strong> We store your memberships, follows and notification choices privately with your account. Joining a community does not share your home address. Public posts can show the area or topic you choose to post in. Directory searches run on your device. We do not enrol you based on device location.</p>
        <p>We use browser storage to maintain your sign-in and temporarily remember your return destination and any group invitation during social sign-in. Example saves, budgets, votes, messages and community posts are temporary. Changing accounts resets them. Older versions may have left records on your device. These are not automatically uploaded. Clearing site data removes these local records and signs you out.</p>
      </>],
      ["sharing", "Listings and private groups", <>
        <p>When you import a listing, our server receives the URL and requests the public page to find details and photos. Only paste public links. Avoid links containing personal tokens or private account information. Loading a photo directly from another site can reveal your IP address and browser information to that site.</p>
        <p>Supabase stores private group names, membership, invitations and shared comparisons. Sharing copies the selected homes’ details, links, photos, notes and any included journey information to the group. Members can see that copy. Your saved decision and the reason for it stay private to your account.</p>
        <p>Deleting a personal comparison leaves the group copy in place. If you created the shared comparison, remove it separately in <Link href="/groups?private=1">your private group</Link>. Invitation links expire after seven days.</p>
      </>],
      ["questions", "Comparison questions", <>
        <p>The comparison controls and suggested questions run in your browser. If you submit a written question to Kriby, our AI assistant, our server checks your account and sends the question to OpenAI to identify a comparison topic and any weekly limit. We do not attach your listings, account details or notes to the question. Leave personal details out of your message.</p>
        <p>We limit paid requests using a coded account identifier and request times. We record the model, response time, outcome and usage estimates without the text of your question. For up to 30 seconds, we can reuse a topic and weekly limit for the same question from the same account.</p>
      </>],
      ["measurement", "Optional measurement and experiments", <>
        <p>Signed-in users can opt in through <Link href="/profile#measurement">Profile</Link>.
          We validate published listing IDs and record activity types and times against a random participant ID.
          We count referral channels and eligible purchase totals in group reports. A single-use code expires after 14 days.
          We do not share the recipient’s account with the sender.</p>
        <p>Experiments require a separate choice. Turning it off removes your assignment and exposure.
          Withdraw measurement to erase participation, events and unused codes. Participation expires after 180 days.
          Purchase records have their own lifecycle. Optional comparison and accuracy ratings are separate submissions
          linked to your account and a published listing. Scheduled cleanup removes expired records and ratings older than 180 days. Ratings do not verify evidence.</p>
      </>],
      ["living", "Private household management", <>
        <p>My Home keeps your move private. A home does not publish an occupancy record on a listing.
          Only share the single-use invitation code with someone you want to join. Members can see the household
          name and nicknames. They can see the item total and their own proposed share for expenses assigned to them.</p>
        <p>The workspace owner can see allocations and recorded contributions. Tenancy dates, linked document text
          and utility readings stay private to the owner. In-app reminders appear in the recipient’s notification centre.
          Kribwise does not collect or transfer household funds.</p>
        <p>Only the owner can see maintenance correspondence, checklists and saved cost comparisons.
          Closing keeps a private owner archive, removes other members and ends reminders.
          Export downloads records visible to you. Vault files must be downloaded separately.</p>
        <p>Outcome research and feedback are separate opt-ins. Research uses a selected comparison, property type
          and rating after review. Feedback records expense tracking usefulness, willingness to pay and a return
          visit on days 30–36. Withdraw in My Home. Completed group summaries remain after withdrawal.
          These studies do not add household information to public listings.</p>
        <p>Leaving a household removes access and replaces your nickname on past ledger entries.
          Deleting the workspace removes its records for everyone. Account documents keep their own seven-day
          expiry unless deleted sooner. Downloaded copies remain on your device.</p>
      </>],
      ["partners", "Optional partner services", <>
        <p>Partner ads appear separately from home recommendations. You can visit without a referral code.
          With your agreement we send the named partner a random code to attribute a purchase for up to 30 days.
          The partner receives normal web connection information when you visit. We do not send your account details,
          home searches, budget or preferences.</p>
        <p>You can <Link href="/profile#partner-privacy">withdraw referral consent or delete partner feedback</Link>.
          Withdrawal stops future matching. We keep separate transaction records for commission accounting and reversals.
          Optional feedback is linked to your account for up to 90 days. This choice does not enrol you in marketing.</p>
      </>],
      ["processing", "Why we use data and who receives it", <>
        <p>We rely on performance of our agreement with you to provide requested account, comparison and group features. Providing account details is optional, but we need them for sign-in and private groups.</p>
        <p>We rely on our legitimate interests in keeping the service secure and reliable to investigate errors and prevent misuse. Vercel hosts the site and Supabase provides authentication and database services. Even when you browse as a guest, they may process technical information such as IP addresses, request times and device information.</p>
        <p>Processing may take place outside the UK. For information on processing locations and transfer safeguards applicable to your data, contact <Contact />.</p>
      </>],
      ["retention", "How long information lasts", <>
        <p>Guest comparisons expire with the visit. Account records remain until you replace or delete them, or your account is deleted. Group records remain until removed or the group is deleted. Expired invitation records may remain after the links stop working.</p>
        <p>Hosting and authentication logs follow the retention settings of the services we use. Backup copies may remain until their scheduled expiry. We may retain information needed to meet a legal obligation or resolve a dispute for as long as that need continues.</p>
      </>],
      ["rights", "Your rights and choices", <>
        <p>Depending on the circumstances, you can request access, correction, deletion, restriction or a portable copy of your information. You can object to processing based on legitimate interests and withdraw consent where we rely on it.</p>
        <p>To exercise a right or request account deletion, use the account-deletion control in <Link href="/profile">Profile</Link> and confirm your account email, or email <Contact /> from your account address. We may need to verify your identity. Never send a password. You can also disconnect Kribwise in <a href="https://myaccount.google.com/connections">Google Account connections</a>. Disconnecting Google leaves the Kribwise account in place.</p>
        <p>If you’re concerned about our handling of your data, you can complain to the <a href="https://ico.org.uk/make-a-complaint/">UK Information Commissioner’s Office</a>.</p>
      </>],
    ]} />;
}
