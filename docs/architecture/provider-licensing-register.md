# Provider licensing register

KW-501 has **no approved external providers**. This is an internal enablement register. Pending entries grant no permissions to this framework.

| Provider / version | Review and scope | Commercial use | Storage and cache | Redistribution | Derived data | Attribution | Retention |
| --- | --- | --- | --- | --- | --- | --- | --- |
| synthetic-epc v1 and test aliases | Synthetic, local tests only | No production use | Disposable fixtures only | Test assertions only | Test calculations only | Kribwise synthetic fixture, no display credit required | No provider limit, discard test DB after run |
| MHCLG domestic EPC v1 (England and Wales) | [Terms](https://get-energy-performance-data.communities.gov.uk/guidance/licensing-restrictions) reviewed for development, production pending | OGL v3 for non-address data | Non-address claims only, privacy review pending | Approved non-address projection only, never provider address fields | OGL v3 subject to privacy review | MHCLG and OGL link on detailed Passport records | No live retention approved, address matching in memory only |
| Council tax band extract and annual local charges | [KW-504](council-tax.md), pending separate approval for each dataset | Disabled | Synthetic fixtures only | Disabled | Disabled | Confirm for each authority and band source | No live retention approved |
| [Water and wastewater](water-intelligence.md) | Supplier boundaries, assessed charges and tariffs pending per supplier | Disabled | Fixtures only | Disabled | Disabled | Supplier and tariff edition required | No live retention |
| [Broadband](broadband-intelligence.md) | Infrastructure, operator offers and measurements pending per feed | Disabled | Fixtures only | Disabled | Disabled | Publisher, release and precision required | No live retention |
| [Mobile](mobile-intelligence.md) | Operator models and test results pending | Disabled | Fixtures only | Disabled | Disabled | Operator, publisher and release required | No live retention |
| [Additional expenses](recurring-property-expenses.md) | Permit schedules, listings and agreements pending | Disabled | Fixtures only | Disabled | Disabled | Public-safe source and reference required | No live retention |
| Address candidates in [KW-306](address-resolution.md) | Pending separate review for enrichment | Disabled | Disabled | Disabled | Disabled | Unknown | Unknown |

Mock permission flags simulate a permissive licence inside the synthetic registry. They confer no external rights. No energy, tax, utility, connectivity, location or address adapter is registered at application startup. See the [EPC review](epc-provider.md) for the distinction between reusable certificate fields and restricted address data.

Before enabling an adapter, record its ID and version, data product, jurisdiction, terms URL and edition, review date, responsible reviewer, approval reference, permitted purposes and audiences, all rights above, exact credit and display rules, deletion deadlines and next review date. Confirm processing of identifiers, geographic coverage, price, quotas and credential handling. Mirror the reviewed decision in the server definition and test it. A configuration switch alone cannot approve a pending definition.

On changed or uncertain terms, disable the registration, suspend queued work, audit existing copies and derived outputs and apply the agreed retention process before reapproval. Disabling an adapter stops future selection. It cannot retract previously published information.
