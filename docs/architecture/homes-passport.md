# Homes and Property Passport · KW-401–406

## Rollout

Leave KRIBWISE_HOMES_PASSPORT unset for the existing catalogue. Set the server variable to 1 in an isolated preview to enable the new Homes links, discovery, approved media and detail routes. Redeploy after changes. The separate canonical_properties database flag still controls KW-310 data. No migration, backfill or automatic publication occurs. With no mapping a published listing has a partial passport based on the existing feed.

- /houses and /houses?saved retain the current filters, URL import and comparison tray.
- /houses/{listing UUID} reads the published catalogue. Unpublished listings cannot be opened by ID.
- /houses/property-{property UUID} is a directory record without a listing. Only approved directory entries are routable.
- /houses?sample=1 and /houses/demo-oak use the existing illustrative catalogue. Demo pages never call the property API.

Search uses the loaded catalogue plus approved search fields. It ignores case, punctuation and postcode spacing. It makes no geocoder requests. The area shortcuts use the loaded areas. Up to six recent detail links live in the Homes layout in memory and are filtered to the current feed. Leaving Homes, refreshing or changing accounts can clear them. Saves and comparisons use existing account, guest and demo state. The existing link importer still opens /create. It never populates the public directory.

## Approved public mappings

KRIBWISE_HOMES_DIRECTORY is an optional JSON array read on the server. It is a small, reviewed publication list pending a dedicated catalogue management workflow. Treat **every field as public**. Never put private addresses, keys, unapproved links or imported records here. Only link an exact listing and entity after review. A listing UUID does not establish canonical identity. Review the mapping again if the listing is repurposed, access changes or a merge is reversed.

The following IDs and descriptions are synthetic. No example mapping is enabled in the application.

```json
[
  {
    "listingId": "00000000-0000-4000-8000-000000000401",
    "propertyId": "00000000-0000-4000-8000-000000000402",
    "address": "Example Road",
    "postcode": "ZZ1 1ZZ",
    "characteristics": {
      "target": { "level": "dwelling", "id": "00000000-0000-4000-8000-000000000402" },
      "furnishing": "Unfurnished",
      "parking": "Permit required",
      "accessibility": "Step-free entrance",
      "outdoorSpace": "Shared courtyard"
    },
    "photos": [
      {
        "permission": "approved",
        "src": "/homes-media/example.webp",
        "alt": "Shared courtyard with a paved path",
        "credit": "Example photographer"
      }
    ]
  },
  {
    "propertyId": "00000000-0000-4000-8000-000000000403",
    "label": "Illustrative historical record"
  }
]
```

The directory accepts up to 500 records subject to deployment environment limits. A malformed directory or duplicated route key disables enrichment. Only add images with documented redistribution rights and supply credit and useful alt text. Up to 12 approved photos per entry are supported under apps/web/public/homes-media. Public assets are accessible independently of feature flags. Remove files as well as mappings when permission expires. The flagged catalogue and gallery never load provider image URLs.

## Evidence and offers

The browser requests anonymous, uncached KW-310 responses and checks the returned property ID and section. Public history, supporting evidence and additional offers load on demand. Private user data is outside this discovery flow. The directory is independent of API visibility, so only publish directory information that remains safe if the API is disabled. The property API never supplies a private street address to this view.

Listing bedrooms and garden descriptions are kept separate from scoped characteristics. Additional furnishing, parking, accessibility and outdoor descriptions require the exact API property ID and level. These supplementary fields are labelled unverified. Existing catalogue numbers have a weekly period but no explicit pricing basis. The new view leaves that basis unconfirmed and displays each canonical offer separately. Estimated costs use existing listing rent, bills and weeks. Deposits are separate. No offer, historical price or recorded move-in date by itself establishes current availability.

## Checks

Run npm run typecheck, npm run test:unit, npm run test:integration, npm run build and npm run test:e2e. Browser fixtures enable the flag only in the isolated test server. They cover desktop and mobile, the two themes, keyboard photo navigation, recent and saved homes, Compare, postcode discovery and an offer-free record. Component tests cover flag defaults, absent data, media permissions, entity mismatch and stale information.
