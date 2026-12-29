export function PreferenceMeter({ label, value, unit }: {
  label: string;
  value: number | null;
  unit: "%" | "/100";
}) {
  return (
    <div className="preference-meter">
      <span>{label}</span>
      <strong>{value === null ? "Unavailable" : value + unit}</strong>
      {value !== null && (
        <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={value} aria-valuetext={value + unit}>
          <span style={{ width: value + "%" }} />
        </div>
      )}
    </div>
  );
}
