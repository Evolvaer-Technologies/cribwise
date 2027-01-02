import { notFound } from "next/navigation";
import { ListingPreviewAccess } from "./preview-access";

export const metadata = { title: "Prepare a listing · Preview", robots: { index: false, follow: false } };

export default function NewProfessionalListing() {
  if (process.env.NEXT_PUBLIC_PROFESSIONAL_LISTING_PREVIEW_ENABLED !== "true") notFound();
  return <ListingPreviewAccess />;
}
