import { validateDeployment } from "./lib/server/deployment.mjs";

export function register() {
  validateDeployment(process.env);
}
