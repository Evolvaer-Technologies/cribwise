import { costRequest } from "../../../../lib/server/true-cost";
export function POST(request: Request) {
  return costRequest(request, true);
}
