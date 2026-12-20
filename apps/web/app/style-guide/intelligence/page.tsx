import Link from "next/link";
import { IntelligenceCard, IntelligenceSection, IntelligenceSummary, IntelligenceMetric,
  IntelligenceLoadingState, InsightItem } from "../../intelligence/insights";
import { EvidenceDrawer, EvidenceIndicator, CommunityObservation, ConflictingEvidence,
  type Source } from "../../intelligence/evidence";
import { CostBreakdown, CostRange, PriceDisplay, SavingsIndicator,
  ContractCost, HouseholdCost, UpfrontCost } from "../../intelligence/finance";
import { ContextualHelp, ExplainThis, RecommendedQuestions, TerminologyDefinition } from "../../intelligence/explanations";
import { InterfaceState } from "../../intelligence/state";

export const metadata = { title: "Interface examples", robots: { index: false } };

const listing: Source = { type: "Listing", name: "Example advert" };
const community: Source = { type: "Community", name: "Example renter report" };

export default function InterfaceExamples() {
  return <div className="kw-stack content" data-origin="demo">
    <Link href="/style-guide">← Style guide</Link>
    <h1>Intelligence components</h1>
    <p>Illustrative only. All amounts, reports and sources below are fictional.</p>
    <IntelligenceSection title="Review a home">
      <IntelligenceCard title="Rent and bills" tone="financial">
        <IntelligenceSummary>Example · The rent covers water. Electricity is separate.</IntelligenceSummary>
        <IntelligenceMetric label="Monthly rent" value="£900" />
        <CostBreakdown items={[
          { label: "Rent", amount: 900, period: "month" },
          { label: "Water", amount: 0, period: "month" },
          { label: "Electricity", amount: null, period: "month" },
        ]} />
        <ExplainThis topic="included bills" summary="Ask if there is a usage limit."
          details={<p>Example · A usage limit can leave you responsible for extra charges. Ask for the terms in writing.</p>}
          sources={[listing]} />
      </IntelligenceCard>
      <IntelligenceCard title="Check the terms" tone="caution">
        <InsightItem tone="caution">Two example sources disagree about heating.</InsightItem>
        <EvidenceIndicator source={listing} confidence="Low" verification="Disputed"
          freshness="Stale" checkedOn="3 May 2025" />
        <EvidenceDrawer trigger="Review evidence" title="Example heating evidence">
          <ConflictingEvidence claims={[
            { source: listing, statement: "Heating included" },
            { source: community, statement: "Heating billed separately" },
          ]} />
          <CommunityObservation source={community} observation="We paid for heating in winter." />
          <RecommendedQuestions questions={["Which bills are included in the signed contract?"]} />
        </EvidenceDrawer>
      </IntelligenceCard>
      <IntelligenceCard title="Plan your move" tone="explanation">
        <UpfrontCost amount={null} />
        <ContractCost duration="12 months" amount={10800} />
        <HouseholdCost basis="household" amount={900} period="month" />
        <ContextualHelp label="What is an upfront cost?">
          <TerminologyDefinition term="Upfront cost" definition="Money due before moving in, such as a deposit." />
        </ContextualHelp>
      </IntelligenceCard>
    </IntelligenceSection>
    <IntelligenceSection title="Independent examples">
      <IntelligenceCard title="Other price formats">
        <PriceDisplay amount={165.50} period="week" />
        <CostRange low={90} high={125} period="month" />
        <SavingsIndicator amount={185} period="year" />
      </IntelligenceCard>
      <IntelligenceCard title="Missing evidence">
        <EvidenceIndicator />
      </IntelligenceCard>
    </IntelligenceSection>
    <IntelligenceSection title="Interface states">
      <IntelligenceLoadingState />
      <InterfaceState state="empty" message="Add a home to start comparing." />
      <InterfaceState state="error" message="The example request failed." />
      <InterfaceState state="unavailable" message="No source is available." />
      <InterfaceState state="partial"><UpfrontCost /></InterfaceState>
      <InterfaceState state="stale"><PriceDisplay amount={130} period="week" /></InterfaceState>
    </IntelligenceSection>
  </div>;
}
