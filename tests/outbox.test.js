import test from "node:test";
import assert from "node:assert/strict";
import {enqueue, sendEvent} from "../src/outbox.js";

test("Po braku odpowiedzi bazy można ponowić ten sam wpis bez duplikatu", async t => {
  t.mock.timers.enable({apis:["setTimeout"]});
  const state = {known:true, last:null, pending:[], revision:0};
  let blocked = true, aborts = 0, writes = 0;
  const db = {
    close() {},
    transaction() {
      const tx = {
        abort() { aborts++; },
        objectStore: () => ({
          get() {
            const req = {result:state};
            if (!blocked) queueMicrotask(() => { req.onsuccess(); tx.oncomplete(); });
            return req;
          },
          put() { writes++; }
        })
      };
      return tx;
    }
  };
  globalThis.indexedDB = {open() {
    const req = {result:db};
    queueMicrotask(() => req.onsuccess());
    return req;
  }};
  t.after(() => { db.onclose(); delete globalThis.indexedDB; });
  const event = {id:"test", target:null, kind:"start", at:"2026-10-01T10:00:00Z"};
  const result = enqueue("test",event);
  await new Promise(resolve => setImmediate(resolve));
  t.mock.timers.tick(8000);
  await assert.rejects(result, /storage_timeout/);
  assert.equal(aborts,1);
  blocked = false;
  await enqueue("test",event);
  await enqueue("test",event);
  assert.equal(writes,1);
  assert.deepEqual(state.pending,[event]);
  state.pending = [];
  state.last = {id:"shift", evidence:[{request_id:event.id}]};
  await enqueue("test",event);
  assert.equal(writes,1);
});

test("Stara i nowa kolejka wysyłają te same bajty JPEG oraz pierwotną godzinę", async () => {
  const bytes = new Uint8Array([255,216,255,217]);
  const at = "2026-10-01T10:00:00Z";
  const client = {
    from: () => ({select: () => ({eq: () => ({maybeSingle: () => ({data:null})})})}),
    storage:{from: () => ({upload: async (path, file) => {
      assert.equal(path,"user/event.jpg");
      assert.equal(file.type,"image/jpeg");
      assert.deepEqual(new Uint8Array(await file.arrayBuffer()),bytes);
      return {};
    }})},
    rpc(name, data) {
      assert.equal(name,"record_captured_shift");
      assert.equal(data.captured,at);
      assert.equal(data.event_id,"event");
      return {data:"shift"};
    }
  };
  for (const photo of [new Blob([bytes],{type:"image/jpeg"}),bytes.buffer]) {
    assert.equal(await sendEvent(client,"user",{id:"event",at,photo,kind:"start"}),"shift");
  }
});
