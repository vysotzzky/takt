import { icon } from "./visual.js";
import { fetchEmployees, mapLink, shiftLength, toCsv, warsawMonth, warsawTime } from "./report.js";

const pageSize = 30;

export function mountHistory(host, client, admin) {
  host.replaceChildren(document.querySelector("#history-view").content.cloneNode(true));
  const get = selector => host.querySelector(selector);
  const month = get('[name="month"]'), person = get('[name="employee"]');
  const results = get(".history-results"), status = get(".view-status"), more = get(".more"), csv = get(".export");
  const dialog = get("dialog"), image = dialog.querySelector("img"), photoStatus = dialog.querySelector("p");
  let generation = 0, alive = true, cursor = null, shown = 0, photoVersion = 0, photoUrl;
  csv.insertAdjacentHTML("afterbegin", icon("download",18));
  month.value = warsawMonth();
  person.closest("label").hidden = !admin;

  function clearPhoto() {
    photoVersion++;
    image.removeAttribute("src"); image.hidden = true;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    photoUrl = null;
  }
  dialog.onclose = clearPhoto;
  dialog.querySelector("button").onclick = () => dialog.close();
  async function showProof(proof) {
    clearPhoto();
    const version = photoVersion;
    dialog.querySelector("h3").textContent = proof.kind === "start" ? "Zdjęcie rozpoczęcia" : "Zdjęcie zakończenia";
    photoStatus.textContent = "Pobieranie zdjęcia…"; dialog.showModal();
    try {
      const {data,error} = await client.storage.from("takt-evidence").download(proof.photo_path);
      if (error) throw error;
      if (!alive || version !== photoVersion || !dialog.open) return;
      photoUrl = URL.createObjectURL(data); image.src = photoUrl; image.hidden = false; photoStatus.textContent = "";
    } catch { if (alive && version === photoVersion) photoStatus.textContent = "Nie udało się pobrać zdjęcia. Sprawdź połączenie."; }
  }
  const tileDay = new Intl.DateTimeFormat("pl-PL", {timeZone:"Europe/Warsaw",day:"2-digit"});
  const tileMonth = new Intl.DateTimeFormat("pl-PL", {timeZone:"Europe/Warsaw",month:"short"});
  function card(row) {
    const el = document.createElement("article");
    el.className = "shift-card";
    const title = document.createElement("h3"); title.textContent = row.employee_name;
    const time = document.createElement("p"); time.textContent = warsawTime(row.started_at) + " – " + (warsawTime(row.ended_at) || "W pracy");
    const duration = document.createElement("strong"); duration.textContent = row.ended_at ? "Czas pracy · " + shiftLength(row) : "Zmiana w toku";
    const tile = document.createElement("span");
    tile.className = "date-tile"; tile.setAttribute("aria-hidden","true");
    const day = document.createElement("b"), started = new Date(row.started_at);
    day.textContent = tileDay.format(started);
    tile.append(day,tileMonth.format(started));
    el.append(tile,title,time,duration);
    for (const proof of row.proofs) {
      const line = document.createElement("div"); line.className = "proof-links";
      const label = document.createElement("span"); label.textContent = proof.kind === "start" ? "Początek" : "Koniec";
      const map = document.createElement("a"); map.textContent = "Google Maps"; map.href = mapLink(proof); map.target = "_blank"; map.rel = "noopener noreferrer";
      const photo = document.createElement("button"); photo.type = "button"; photo.className = "text-action"; photo.textContent = "Zdjęcie"; photo.onclick = () => showProof(proof);
      line.append(label,map,photo,"± " + Math.ceil(proof.accuracy_m) + " m"); el.append(line);
    }
    return el;
  }
  async function readPage(filters, after, size) {
    const {data,error} = await client.rpc("shift_history",{
      month_start:filters.month + "-01", employee_filter:filters.employee || null,
      before_time:after?.started_at || null, before_id:after?.id || null, page_size:size,
    });
    if (error) throw error;
    return data;
  }
  const filters = () => ({month:month.value, employee:admin ? person.value : null});
  async function load(append = false) {
    const version = ++generation;
    if (!append) { cursor = null; shown = 0; results.replaceChildren(); }
    const selected = filters();
    more.hidden = true; more.disabled = true; csv.disabled = true;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(selected.month)) { status.textContent = "Wybierz prawidłowy miesiąc."; return; }
    status.textContent = "Pobieranie historii…";
    try {
      const rows = await readPage(selected,cursor,pageSize+1);
      if (!alive || version !== generation) return;
      const visible = rows.slice(0,pageSize);
      results.append(...visible.map(card)); shown += visible.length;
      cursor = visible.at(-1) || cursor;
      more.hidden = rows.length <= pageSize; more.disabled = false;
      status.textContent = shown ? "Wyświetlone zmiany: " + shown : "Brak zmian dla wybranych filtrów.";
      csv.disabled = !shown;
    } catch {
      if (!alive || version !== generation) return;
      status.textContent = "Nie udało się pobrać historii. Sprawdź internet i ponów.";
      more.hidden = false; more.disabled = false; more.textContent = "Ponów pobieranie";
    }
  }
  csv.onclick = async () => {
    const version = generation, selected = filters(), all = [];
    csv.disabled = true; more.disabled = true; status.textContent = "Przygotowywanie CSV…";
    try {
      let after = null;
      do {
        const part = await readPage(selected,after,200);
        if (!alive || version !== generation) return;
        all.push(...part); after = part.length === 200 ? part.at(-1) : null;
      } while (after);
      const url = URL.createObjectURL(new Blob([toCsv(all)],{type:"text/csv;charset=utf-8"}));
      const link = document.createElement("a"); link.href = url; link.download = "Takt-zmiany-"+selected.month+".csv";
      host.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),2000);
      status.textContent = "Zapisano CSV. Liczba zmian: " + all.length + ".";
    } catch { if (alive && version === generation) status.textContent = "Eksport nie powiódł się. Ponów pobieranie CSV."; }
    finally { if (alive && version === generation) { csv.disabled = false; more.disabled = false; } }
  };
  more.onclick = () => { more.textContent = "Pokaż więcej"; load(true); };
  month.onchange = person.onchange = () => { more.textContent = "Pokaż więcej"; load(); };
  async function fillPeople() {
    person.disabled = true;
    try {
      const people = await fetchEmployees(client);
      if (alive) person.append(...people.map(p => new Option(p.display_name + (p.archived_at ? " (usunięty z zespołu)" : p.is_active ? "" : " (konto zablokowane)"),p.id)));
    } catch { if (alive) get(".filter-error").textContent = "Lista pracowników jest niedostępna. Otwórz ponownie historię."; }
    finally { if (alive) person.disabled = false; }
  }
  if (admin) fillPeople();
  load();
  return () => { alive = false; generation++; if (dialog.open) dialog.close(); clearPhoto(); };
}
