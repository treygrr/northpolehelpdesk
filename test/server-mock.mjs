// Stand-in for @netlify/server: fake WebSockets that record what the server sends them.
export const sockets = (globalThis.__sockets ||= []);

class FakeSocket {
  OPEN = 1;
  readyState = 1;
  sent = [];
  onmessage = null;
  onclose = null;
  send(d) {
    this.sent.push(JSON.parse(d));
  }
  close() {
    this.readyState = 3;
    this.onclose?.({ code: 1000 });
  }
  /** Simulates the browser sending a message. */
  async say(msg) {
    await this.onmessage?.({ data: JSON.stringify(msg) });
  }
  last() {
    return this.sent.at(-1)?.data;
  }
}

export function upgradeWebSocket() {
  const socket = new FakeSocket();

  sockets.push(socket);
  return { socket, response: new Response(null, { status: 200 }) };
}

export const getWebSockets = () => sockets.filter((s) => s.readyState === 1);

export const onShutdown = () => {};

export const onStart = () => {};

export const onHealthCheck = () => {};

export const getContext = () => {
  throw new Error("not in a request");
};
