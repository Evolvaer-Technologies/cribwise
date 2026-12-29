import "./vote-meter.css";

export function VoteMeter({ count, members, label }: {
  count: number;
  members: number;
  label: string;
}) {
  return (
    <span className="vote-meter">
      <span>{label}</span>
      {members > 0 && (
        <span className="vote-track" aria-hidden="true">
          <span style={{ width: Math.min(100, count * 100 / members) + "%" }} />
        </span>
      )}
    </span>
  );
}
