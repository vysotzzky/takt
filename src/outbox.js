// One IndexedDB transaction updates a single employee's snapshot and ordered outbox.
const storageTimeout = 8000;
let database;
function openStore() {
  if (!database) {
    const opening = new Promise((resolve, reject) => {
      const req = indexedDB.open("takt-shifts-v1", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("accounts");
      req.onsuccess = () => {
        const db = req.result;
        if (database !== opening) { db.close(); return; }
        db.onclose = db.onversionchange = () => {
          if (database === opening) database = null;
          db.close();
        };
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    database = opening;
  }
  return database;
}

export function accountState(user, change) {
  const opening = openStore();
  return new Promise((resolve, reject) => {
    let tx, db, state, cause, expired = false;
    const reset = () => {
      if (database === opening) database = null;
      db?.close();
    };
    // An unanswered open/get/put must not lock the confirmation form indefinitely.
    const timer = setTimeout(() => {
      expired = true;
      try { tx?.abort(); } catch { /* The commit may already have completed. */ }
      reset();
      reject(new Error("storage_timeout"));
    }, storageTimeout);
    opening.then(connection => {
      if (expired) return;
      db = connection;
      tx = db.transaction("accounts", change ? "readwrite" : "readonly");
      tx.oncomplete = () => { clearTimeout(timer); resolve(state); };
      tx.onabort = () => {
        clearTimeout(timer);
        reject(cause || tx.error || new Error("storage_failed"));
      };
      const store = tx.objectStore("accounts");
      const req = store.get(user);
      req.onsuccess = () => {
        if (expired) return;
        state = req.result || {known:false, last:null, pending:[], revision:0};
        if (!change) return;
        try {
          if (change(state) !== false) { state.revision++; store.put(state, user); }
        } catch (error) { cause = error; tx.abort(); }
      };
    }).catch(error => {
      clearTimeout(timer);
      reset();
      reject(error);
    });
  });
}

export function applyEvent(last, event, shiftId) {
  const evidence = {request_id:event.id, kind:event.kind, latitude:event.lat, longitude:event.lng, accuracy_m:event.accuracy};
  if (event.kind === "start") return {id:shiftId || "local:"+event.id, started_at:event.at, ended_at:null, evidence:[evidence]};
  if (!last) return null;
  return {...last, ended_at:event.at, evidence:[...(last?.evidence || []), evidence]};
}

export const projected = state => state.pending.reduce((last, e) => applyEvent(last, e), state.last);
const activeId = last => last && !last.ended_at ? last.id : null;

export async function enqueue(user, event) {
  return accountState(user, state => {
    if (state.pending.some(e => e.id === event.id) ||
        state.last?.evidence?.some(e => e.request_id === event.id)) return false;
    const last = projected(state);
    const matchesStart = event.target?.startsWith("local:") && activeId(last) &&
      last.evidence.some(e => e.kind === "start" && "local:"+e.request_id === event.target);
    if (!state.known || (activeId(last) !== event.target && !matchesStart)) throw new Error("shift_changed");
    state.pending.push(event);
  });
}

export async function sendEvent(client, user, event) {
  const existing = await client.from("evidence").select("shift_id").eq("request_id", event.id).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) return existing.data.shift_id;
  const path = user + "/" + event.id + ".jpg";
  // Older queued confirmations already contain a Blob.
  const jpeg = event.photo instanceof ArrayBuffer ? new Blob([event.photo], {type:"image/jpeg"}) : event.photo;
  const {error:upload} = await client.storage.from("takt-evidence").upload(path, jpeg, {contentType:"image/jpeg", upsert:false});
  if (upload && !["409","Duplicate","ResourceAlreadyExists"].includes(String(upload.statusCode))
      && !["Duplicate","ResourceAlreadyExists"].includes(upload.code) && !/already exists/i.test(upload.message)) throw upload;
  const linked = event.target?.startsWith("local:");
  const {data,error} = await client.rpc("record_captured_shift", {
    event_kind:event.kind, event_id:event.id, expected_shift:linked ? null : event.target,
    start_request:linked ? event.target.slice(6) : null, lat:event.lat, lng:event.lng,
    accuracy:event.accuracy, captured:event.at,
  });
  if (error) throw error;
  return data;
}

export async function discardEvent(client, user, event) {
  const {data,error} = await client.rpc("discard_unlinked", {event_id:event.id});
  if (error) throw error;
  if (!data) return false; // The event reached the server before the response was lost.
  const removed = await client.storage.from("takt-evidence").remove([user+"/"+event.id+".jpg"]);
  if (removed.error) throw removed.error;
  return true;
}
