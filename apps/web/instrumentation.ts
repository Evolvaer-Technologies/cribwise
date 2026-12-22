import { observe } from "./lib/server/operations";
import { validateDeployment } from "./lib/server/deployment.mjs";

export function register() {
  validateDeployment(process.env);
}

export async function onRequestError() {
  observe("framework", 500);
}
