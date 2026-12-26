import { createHandler, type InMsg, type OutMsg } from "../lib/pipeline";

const ctx: any = self;
const handle = createHandler((m: OutMsg) => ctx.postMessage(m));

// žinutės apdorojamos nuosekliai (viena nuotrauka vienu metu)
let chain: Promise<void> = Promise.resolve();
ctx.onmessage = (e: MessageEvent<InMsg>) => {
  const m = e.data;
  if (m.type === "cancel") {
    handle(m);
    return;
  }
  chain = chain.then(() => handle(m));
};
