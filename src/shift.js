import { accountState, applyEvent, projected, enqueue, sendEvent, discardEvent } from "./outbox.js";
const warsaw = new Intl.DateTimeFormat("pl-PL", {
  timeZone: "Europe/Warsaw", dateStyle: "short", timeStyle: "medium",
});

export function elapsed(start, end) {
  const seconds = Math.max(0, Math.floor((end - start) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, "0")).join(":");
}

function place(lat, lng, accuracy) {
  const link = document.createElement("a");
  const url = new URL("https://www.google.com/maps/search/");
  url.search = new URLSearchParams({ api: "1", query: [lat, lng].join(",") });
  link.href = url.href;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Otwórz w Google Maps";
  return [link, document.createTextNode(" · dokładność " + Math.ceil(accuracy) + " m")];
}

export function mountShift(section, client, user) {
  const panel = document.querySelector("#shift-panel").content.cloneNode(true);
  section.querySelector(".workspace-body").replaceChildren(panel);
  const find = selector => section.querySelector(selector);
  const status = find("#shift-status"), clock = find("#elapsed"), action = find("#shift-action");
  const note = find("#queue-status"), retry = find("#queue-retry"), discard = find("#queue-discard");
  let last, state, clearEditor, mounted = true, running = false, again = false;
  const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("takt-"+user) : null;

  function tick() {
    clock.textContent = last ? elapsed(Date.parse(last.started_at), last.ended_at ? Date.parse(last.ended_at) : Date.now()) : "00:00:00";
  }
  function render(current, detail = "") {
    if (!mounted) return;
    state = current; last = projected(current);
    const active = last && !last.ended_at;
    const pending = current.pending.length;
    status.textContent = !current.known ? "Pobieranie zmiany…" : active ? "W pracy" : "Poza pracą";
    status.className = active ? "active-state" : "";
    const conflict = current.pending[0]?.conflict;
    const info = pending ? "Na urządzeniu · oczekujące potwierdzenia: " + pending + ". " : "";
    note.textContent = info + (conflict ? "Zdarzenie koliduje ze stanem serwera lub godziną urządzenia. Sprawdź godzinę i ponów albo odrzuć ten wpis." :
      detail || (!navigator.onLine ? "Brak sieci. Synchronizacja wznowi się po połączeniu." : ""));
    retry.hidden = !pending && !detail;
    discard.hidden = !conflict;
    action.disabled = !current.known || Boolean(conflict);
    action.textContent = active ? "Zakończ zmianę" : "Rozpocznij zmianę";
    find("#shift-time").textContent = last ? (active
      ? "Początek · " + warsaw.format(new Date(last.started_at))
      : "Ostatnia zmiana · " + warsaw.format(new Date(last.started_at)) + " – " + warsaw.format(new Date(last.ended_at))) + " (czas polski)" : "";
    tick();
    const log = find("#recent-proof");
    log.replaceChildren();
    if (!last?.evidence?.length) log.textContent = current.known ? "Tu pojawią się potwierdzenia rozpoczęcia i zakończenia zmiany." : "Pobieranie potwierdzeń…";
    for (const item of (last?.evidence ?? []).slice().sort((a,b) => a.kind.localeCompare(b.kind))) {
      const line = document.createElement("p");
      const tag = document.createElement("b");
      tag.textContent = item.kind === "start" ? "Początek" : "Koniec";
      line.append(tag, ...place(item.latitude, item.longitude, item.accuracy_m));
      log.append(line);
    }
  }
  async function sync() {
    if (!mounted) return;
    if (running) { again = true; return; }
    running = true;
    let head;
    try {
      let current = await accountState(user);
      render(current);
      if (!navigator.onLine || !mounted) return;
      while (current.pending.length && mounted) {
        head = current.pending[0];
        const shiftId = await sendEvent(client, user, head);
        current = await accountState(user, s => {
          if (s.pending[0]?.id !== head.id) return false;
          s.last = applyEvent(s.last, head, shiftId);
          s.pending.shift();
        });
        render(current);
        channel?.postMessage("changed");
        head = null;
      }
      if (!mounted) return;
      const revision = current.revision;
      const {data, error} = await client.from("shifts")
        .select("id,started_at,ended_at,evidence(kind,request_id,latitude,longitude,accuracy_m)")
        .eq("employee_id",user).order("started_at",{ascending:false}).limit(1).maybeSingle();
      if (error) throw error;
      current = await accountState(user,s => {
        if (s.revision !== revision || s.pending.length) return false;
        s.last = data; s.known = true;
      });
      render(current);
    } catch (error) {
      if (error.message === "storage_timeout") {
        note.textContent = "Urządzenie nie odpowiedziało. Ponów synchronizację, aby sprawdzić stan zmiany.";
        retry.hidden = false;
        return;
      }
      try {
        const conflict = head && ["shift_changed","event_conflict","invalid_clock","invalid_event","event_discarded"].includes(error.message);
        const current = await accountState(user, conflict ? s => {
          if (s.pending[0]?.id !== head.id) return false;
          s.pending[0].conflict = true;
        } : undefined);
        render(current, "Nie udało się połączyć lub konto wymaga ponownego logowania. Ponów synchronizację.");
      } catch { note.textContent = "Pamięć aplikacji jest niedostępna. Zezwól przeglądarce na zapis danych."; retry.hidden = false; }
    } finally {
      running = false;
      if (again) { again = false; sync(); }
    }
  }
  action.onclick = () => {
    if (clearEditor || !state?.known) return;
    action.hidden = true;
    clearEditor = openProof(section, user, last && !last.ended_at ? last.id : null, () => {
      clearEditor = undefined; action.hidden = false; sync();
    }, current => { render(current); channel?.postMessage("changed"); });
  };
  retry.onclick = sync;
  discard.onclick = async () => {
    const event = state?.pending[0];
    if (!event?.conflict || running || !navigator.onLine) return;
    if (!window.confirm("Odrzucić to konfliktowe potwierdzenie i jego niepowiązane zdjęcie?")) return;
    running = true;
    try {
      if (await discardEvent(client,user,event)) {
        await accountState(user,s => {
          if (s.pending[0]?.id !== event.id) return false;
          s.pending.shift(); s.known = false;
        });
        channel?.postMessage("changed");
      }
    } catch { note.textContent = "Nie udało się usunąć potwierdzenia. Wróć po połączeniu z internetem."; }
    finally { running = false; sync(); }
  };
  const onFocus = () => { if (!document.hidden) sync(); };
  const timer = setInterval(tick, 1000);
  const reconnect = setInterval(() => { if (navigator.onLine && !document.hidden && state?.pending.length && !state.pending[0].conflict) sync(); },30000);
  if (channel) channel.onmessage = async () => { try { render(await accountState(user)); } catch { /* next sync will retry */ } };
  document.addEventListener("visibilitychange", onFocus);
  window.addEventListener("online",sync); window.addEventListener("offline",sync);
  sync();
  return () => {
    mounted = false; clearInterval(timer); clearInterval(reconnect); clearEditor?.(); channel?.close();
    document.removeEventListener("visibilitychange", onFocus);
    window.removeEventListener("online",sync); window.removeEventListener("offline",sync);
  };
}

function openProof(section, user, shiftId, onClose, onStored) {
  const editor = document.querySelector("#proof-editor").content.firstElementChild.cloneNode(true);
  section.querySelector(".shift-hero").after(editor);
  const get = selector => editor.querySelector(selector);
  const title = get("h3"), video = get("video"), preview = get(".preview");
  const photoButton = get("#photo"), geoButton = get("#geo"), save = get("#save-proof"), cancel = get("#cancel");
  const cameraStatus = get("#camera-status"), geoStatus = get("#geo-status"), saveStatus = get("#save-status");
  const signOut = section.querySelector("#sign-out");
  title.textContent = shiftId ? "Potwierdź koniec zmiany" : "Potwierdź początek zmiany";
  title.focus();
  let stream, photo, coords, imageUrl, confirmation, disposed = false, submitted = false;
  const request = crypto.randomUUID();
  const stopCamera = () => { stream?.getTracks().forEach(track => track.stop()); stream = null; video.srcObject = null; video.hidden = true; };
  function dispose() {
    disposed = true; stopCamera(); if (imageUrl) URL.revokeObjectURL(imageUrl); editor.remove();
    window.removeEventListener("pagehide", stopCamera);
  }
  function close() { dispose(); onClose(); }
  window.addEventListener("pagehide", stopCamera);
  cancel.onclick = close;
  function ready() { save.disabled = submitted || !(photo && coords); }
  photoButton.onclick = async () => {
    photoButton.disabled = true; save.disabled = true;
    try {
      if (!stream) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("camera_unavailable");
        const next = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"}}, audio:false});
        if (disposed) { next.getTracks().forEach(track => track.stop()); return; }
        stream = next; video.srcObject = stream; video.hidden = false; await video.play();
        preview.hidden = true; photo = null; ready();
        photoButton.textContent = "Zrób zdjęcie"; cameraStatus.textContent = "";
      } else {
        if (!video.videoWidth || !video.videoHeight) throw new Error("frame_unavailable");
        const ratio = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1,Math.round(video.videoWidth * ratio));
        canvas.height = Math.max(1,Math.round(video.videoHeight * ratio));
        canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.82));
        if (disposed) return;
        if (!blob || blob.size > 3145728) throw new Error("image_size");
        // Store JPEG bytes in IndexedDB without a separate Blob backing file.
        photo = await blob.arrayBuffer();
        if (disposed) return;
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        imageUrl = URL.createObjectURL(blob); preview.src = imageUrl; preview.hidden = false;
        stopCamera(); photoButton.textContent = "Powtórz zdjęcie"; cameraStatus.textContent = "Zdjęcie gotowe."; ready();
      }
    } catch (e) {
      stopCamera(); photoButton.textContent = "Włącz kamerę";
      cameraStatus.textContent = e.name === "NotAllowedError" ? "Zezwól na dostęp do kamery w przeglądarce i włącz ją ponownie."
        : "Brak obrazu. Sprawdź, czy kamera jest podłączona i dostępna dla przeglądarki.";
    } finally { photoButton.disabled = submitted; if (!submitted) ready(); }
  };
  geoButton.onclick = () => {
    if (!navigator.geolocation) { geoStatus.textContent = "Ta przeglądarka nie udostępnia lokalizacji."; return; }
    geoButton.disabled = true; coords = null; ready(); geoStatus.textContent = "Pobieranie lokalizacji…";
    navigator.geolocation.getCurrentPosition(position => {
      if (disposed) return;
      coords = position.coords; geoStatus.replaceChildren(...place(coords.latitude, coords.longitude, coords.accuracy));
      geoButton.disabled = false; ready();
    }, error => {
      if (disposed) return;
      geoStatus.textContent = error.code === 1 ? "Zezwól na lokalizację w przeglądarce i ustawieniach systemu."
        : "Nie udało się ustalić miejsca. Spróbuj ponownie.";
      geoButton.disabled = false; ready();
    }, {enableHighAccuracy:true, timeout:15000, maximumAge:0});
  };
  save.onclick = async () => {
    if (!photo || !coords || save.disabled) return;
    submitted = true; save.disabled = true; photoButton.disabled = true; geoButton.disabled = true;
    const nav = section.querySelectorAll(".workspace-nav button");
    nav.forEach(button => { button.disabled = true; });
    cancel.disabled = true; signOut.disabled = true;
    saveStatus.textContent = "Zapisuję potwierdzenie na urządzeniu…";
    try {
      confirmation ??= {id:request, kind:shiftId ? "stop":"start", target:shiftId,
        photo, lat:coords.latitude, lng:coords.longitude, accuracy:coords.accuracy, at:new Date().toISOString()};
      const current = await enqueue(user, confirmation);
      if (!disposed) { onStored(current); close(); }
    } catch (error) {
      if (disposed) return;
      const changed = error.message === "shift_changed";
      saveStatus.textContent = changed
        ? "Stan zmiany uległ zmianie. Anuluj formularz i sprawdź pulpit."
        : error.message === "storage_timeout"
        ? "Telefon nie potwierdził zapisu. Ponów zapis. Zdjęcie i godzina pozostają bez zmian."
        : "Nie udało się zapisać danych na urządzeniu. Sprawdź wolne miejsce i ponów zapis.";
      save.disabled = changed;
      if (!changed) save.textContent = "Ponów zapis";
    } finally {
      nav.forEach(button => { button.disabled = false; });
      cancel.disabled = false; signOut.disabled = false;
    }
  };
  return dispose;
}
