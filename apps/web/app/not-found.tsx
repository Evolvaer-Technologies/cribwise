import { RouteState } from "./route-state";

export default function NotFound() {
  return <RouteState state="missing" title="Page unavailable" />;
}
