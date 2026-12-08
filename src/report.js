const localClock = new Intl.DateTimeFormat("pl-PL", {
  timeZone:"Europe/Warsaw", year:"numeric", month:"2-digit", day:"2-digit",
  hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23",
});

export function warsawTime(value) {
  return value ? localClock.format(new Date(value)) : "";
}

export function warsawMonth(date = new Date()) {
  const parts = Object.fromEntries(localClock.formatToParts(date).map(p => [p.type,p.value]));
  return parts.year + "-" + parts.month;
}

export function shiftLength(row) {
  if (!row.ended_at) return "";
  const seconds = Math.max(0, Math.floor((Date.parse(row.ended_at) - Date.parse(row.started_at)) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2,"0")).join(":");
}

export function mapLink(proof) {
  const url = new URL("https://www.google.com/maps/search/");
  url.search = new URLSearchParams({api:"1",query:[proof.latitude,proof.longitude].join(",")});
  return url.href;
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"','""') + '"';
}

export function toCsv(rows) {
  const header = ["Pracownik","Początek (Europe/Warsaw)","Koniec (Europe/Warsaw)","Czas pracy (hh:mm:ss)","Status",
    "Początek – Google Maps","Dokładność początku (m)","Koniec – Google Maps","Dokładność końca (m)"];
  const lines = [header];
  for (const row of rows) {
    const start = row.proofs.find(p => p.kind === "start");
    const stop = row.proofs.find(p => p.kind === "stop");
    lines.push([row.employee_name, warsawTime(row.started_at), warsawTime(row.ended_at), shiftLength(row),
      row.ended_at ? "Zakończona":"W pracy", start ? mapLink(start) : "", start?.accuracy_m,
      stop ? mapLink(stop) : "", stop?.accuracy_m]);
  }
  return "\uFEFF" + lines.map(line => line.map(csvCell).join(";")).join("\r\n") + "\r\n";
}

export async function fetchEmployees(client) {
  const people = [];
  let cursor;
  do {
    let query = client.from("profiles").select("id,display_name,is_active,archived_at").eq("role","employee").order("id").limit(200);
    if (cursor) query = query.gt("id",cursor);
    const {data,error} = await query;
    if (error) throw error;
    people.push(...data);
    cursor = data.length === 200 ? data.at(-1).id : null;
  } while (cursor);
  return people.sort((a,b) => a.display_name.localeCompare(b.display_name,"pl") || a.id.localeCompare(b.id));
}
