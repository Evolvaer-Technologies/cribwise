import { validateDeployment } from "./lib/server/deployment.mjs";

export default function configuration(phase) {
  // Type generation does not serve requests or load application data.
  if(process.argv[2]==="typegen") return {};
  if(phase!=="phase-production-build" && phase!=="phase-production-server" && phase!=="phase-development-server")
    return {};
  validateDeployment(process.env);
  return { poweredByHeader:false };
}
