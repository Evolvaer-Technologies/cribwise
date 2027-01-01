import { validateDeployment } from "./lib/server/deployment.mjs";

export default function configuration(phase) {
  // Type generation does not serve requests or load application data.
  if(process.argv[2]==="typegen") return {};
  if(phase!=="phase-production-build" && phase!=="phase-production-server" && phase!=="phase-development-server")
    return {};
  const stage = validateDeployment(process.env);
  return { poweredByHeader:false, env: pulsePreviewDefaults(stage, process.env) };
}

// Temporary public demo. Explicit per-feature settings take precedence.
export function pulsePreviewDefaults(stage, env) {
  if (stage !== "production" || env.KRIBWISE_PULSE_PREVIEW === "off") return {};
  const flags = [
    "NEXT_PUBLIC_PULSE_DISCOVERY",
    "NEXT_PUBLIC_PULSE_PROPERTY_PREVIEW",
    "NEXT_PUBLIC_PROPERTY_WATCHING_PREVIEW",
    "NEXT_PUBLIC_PROFESSIONAL_ANALYTICS",
  ];
  if (env.NEXT_PUBLIC_PULSE_REAL_PUBLISH !== "fixture") flags.push("NEXT_PUBLIC_PULSE_STUDIO");
  return Object.fromEntries(flags.filter(key => env[key] === undefined).map(key => [key, "fixture"]));
}
