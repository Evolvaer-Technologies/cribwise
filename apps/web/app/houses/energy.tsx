import { certificateStatus, decodeEpc, type PassportFact } from "@evolvaer/contracts";

export function energyRecord(fact: PassportFact) {
  return fact.attribute === "epc" && fact.source === "official" ? decodeEpc(fact.value) : null;
}
export function EnergyCertificate({ fact }: { fact: PassportFact }) {
  const record = energyRecord(fact);
  const grade =
    record?.latest.grade ??
    (typeof fact.value === "string" && /^[A-G]$/.test(fact.value) ? fact.value : null);
  const c = record?.latest;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="pp-energy">
      <strong>Energy Performance Certificate</strong>
      <p>
        Recorded rating {grade ?? "unavailable"}
        {c?.score != null && " · Score " + c.score}
      </p>
      <ol aria-label="Energy efficiency from A (most efficient) to G (least efficient)">
        {Array.from("ABCDEFG", (letter, i) => (
          <li
            key={letter}
            style={{ width: 40 + i * 10 + "%" }}
            aria-current={letter === grade ? "true" : undefined}
          >
            {letter}
            {letter === grade ? " · Recorded" : ""}
          </li>
        ))}
      </ol>
      {c && record ? (
        <>
          <p>
            Potential rating {c.potential ?? "unavailable"}
            {c.potentialScore != null && " · Score " + c.potentialScore}
          </p>
          <p>
            <strong>{certificateStatus(c, today)}</strong>
            {c.expires && "Expiry " + c.expires}
          </p>
          <p>
            Inspected {c.inspected ?? "date unavailable"} · Lodged {c.lodged}
          </p>
          <p>Certificate {c.number}</p>
          <details>
            <summary>Assessment and recommendations</summary>
            <dl>
              {Object.entries({
                "Property type": c.type,
                "Floor area": c.area == null ? null : c.area + " m²",
                Heating: c.heating,
                "Fabric and insulation": c.insulation,
                Glazing: c.glazing,
                "Modelled consumption": c.consumption == null ? null : c.consumption + " kWh/m²/year",
                "Potential consumption":
                  c.potentialConsumption == null ? null : c.potentialConsumption + " kWh/m²/year",
                Recommendations: c.recommendations,
              }).map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{(Array.isArray(value) ? value.join(" · ") : value) || "Unavailable"}</dd>
                </div>
              ))}
            </dl>
          </details>
          {record.history.length > 0 && (
            <details>
              <summary>Earlier certificates</summary>
              {record.history.map((h) => (
                <p key={h.number}>
                  {h.lodged} · {h.grade ?? "Rating unavailable"} · {h.number} · Historical
                  {certificateStatus(h, today).startsWith("Expired") ? " (expired)" : ""}
                </p>
              ))}
            </details>
          )}
          {record.partial && <p>Some details were omitted from this summary.</p>}
          <small>
            <a href="https://get-energy-performance-data.communities.gov.uk/">
              MHCLG · England and Wales
            </a>
            . Contains public sector information licensed under the{" "}
            <a href="https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/">
              Open Government Licence v3.0
            </a>
            .
          </small>
        </>
      ) : (
        <p>Certificate details and validity unavailable.</p>
      )}
      <p className="kw-caption">
        A is most efficient. Potential ratings assume improvements. Modelled energy use cannot predict
        household bills. A rating alone cannot establish legal compliance.{" "}
        <a href="https://www.gov.uk/find-energy-certificate">Check the current certificate</a>.
      </p>
    </div>
  );
}
