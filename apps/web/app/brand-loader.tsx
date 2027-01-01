import "./brand-loader.css";

export function BrandLoader({ label }: { label: string }) {
  return <div className="brand-loader" role="status">
    <span className="brand-loader-mark" aria-hidden="true">
      <img src="/kribwise-logo.png" width="64" height="64" alt="" />
    </span>
    <span className="sr-only">{label}</span>
  </div>;
}
