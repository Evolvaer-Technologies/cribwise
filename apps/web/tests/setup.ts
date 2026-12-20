import { setupServer } from "msw/node";
import { afterAll, afterEach } from "vitest";
import { http, HttpResponse } from "msw";

export const server = setupServer();
const communityProperties = () =>
  http.get("*/api/community-properties", () => HttpResponse.json([]));
server.use(communityProperties());
const unexpected: string[] = [];
server.listen({
  onUnhandledRequest(request, print) {
    unexpected.push(new URL(request.url).origin);
    print.error();
  },
});
afterEach(() => {
  server.resetHandlers();
  server.use(communityProperties());
  if (unexpected.length)
    throw new Error("Unexpected network request: " + unexpected.splice(0).join(", "));
});
afterAll(() => server.close());
