import { setupServer } from "msw/node";
import { afterAll, afterEach } from "vitest";

export const server = setupServer();
const unexpected: string[] = [];
server.listen({
  onUnhandledRequest(request, print) {
    unexpected.push(new URL(request.url).origin);
    print.error();
  },
});
afterEach(() => {
  server.resetHandlers();
  if (unexpected.length)
    throw new Error("Unexpected network request: " + unexpected.splice(0).join(", "));
});
afterAll(() => server.close());
