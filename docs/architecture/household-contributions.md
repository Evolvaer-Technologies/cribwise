# Household contributions (KW-606)

Use `calculateHouseholdContributions` from `@evolvaer/contracts` for a household plan in one currency and one recurring period. Each input contains unique member UUIDs, the expected total, expenses with unique obligation UUIDs and an optional default rule. Pass household amounts after resolving person or room pricing and included bills. Reject incomplete totals before allocating. The [True Cost Engine](true-cost-engine.md) adapter `splitAnnualTrueCost` uses the complete annualised amount and annual expense lines. Pass members, a distinct rentId, and optionally defaultRule, roomRents and a rules map keyed by obligation UUID. It refuses unresolved totals and references to omitted or included charges. It does not split deposits, move-in cash or contractual instalments.

## Rules

- Equal shares use all members unless participants are specified.
- Percentage shares use integer basis points. For example 37.5% is 3750. Together they must make 10000.
- Fixed shares must reconcile exactly or explicitly name other participants to split the remainder equally.
- Income-proportional rules use comparable earnings for one common period and currency. Deduct agreed fixed shares for people who prefer not to disclose income. Divide the balance only among positive income weights. Missing income is never inferred. A positive remainder needs a positive weight.
- Individual room rents assign exact amounts per payer and replace the rent rule. Other expenses can still be shared on different terms.
- Personal expenses require one explicit payer. Any shared expense may override the household default. A member outside the chosen participants contributes zero to that line.

Rounding uses the KW-302 largest-remainder allocator independently for each obligation. Equal remainders are resolved by ascending stable member UUID. The engine checks the supplied household total before allocating, checks each expense and then reconciles all member totals. It rejects duplicate participants, repeated charges, negative or fractional minor units and mixed currencies. The result includes line allocations and member totals. It omits income amounts and rule inputs. Contribution ratios can still reveal relative earnings, so treat the entire result as private.

## Interface boundaries

Compare, saved comparisons, Budget, demo Groups and private Groups open a weekly planning panel. The editable prices are local copies. Per-person prices are multiplied by the scenario headcount once. For an unspecified price basis choose one explicitly. Extra bills represent amounts above rent. A blank required bill is unknown. A blank optional personal extra means no extra was added. Budget checks only the first participant’s housing share against the weekly limit. Personal extras are included in the household total.

The planner uses anonymous positions and in-memory React state. It neither writes to the library, group snapshots or browser storage nor sends financial inputs to an API. Switching homes, closing the planner or changing the session clears private inputs. There is no automatic sharing or group synchronisation. The planner cannot determine legal responsibility and does not modify existing comparison rankings or saved budgets.

Unit tests cover allocation and rejection cases. Integration tests exercise annual True Cost reconciliation and a mocked private group session. Mobile browser tests open the planner on Compare, Budget and Groups. Use the existing [test commands](../testing/test-commands.md).
