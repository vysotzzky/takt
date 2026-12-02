const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/>',
  history:'<path d="M3 11a9 9 0 1 1 2 6M3 5v6h6"/><path d="M12 7v5l3 2"/>',
  team:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v2"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
};
export function icon(name, size=20) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ""}</svg>`;
}
function dial() {
  const marks = Array.from({length:60}, (_,i) => {
    const major = i % 5 === 0;
    return `<line x1="100" y1="18" x2="100" y2="${major?30:23}" stroke="${major?'#dce9eb':'#7e949e'}" stroke-width="${major?2.4:1}" transform="rotate(${6*i} 100 100)"/>`;
  }).join("");
  return `<svg class="dial" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="95" fill="#243748" stroke="#6f838b" stroke-width=".6"/>
    <circle cx="100" cy="100" r="89" fill="none" stroke="#4a606c" stroke-width=".6"/>${marks}
    <g fill="none" stroke-linecap="round"><path data-hand="h" d="M100 100V56" stroke="#edf4ee" stroke-width="5.4"/>
    <path data-hand="m" d="M100 100V38" stroke="#edf4ee" stroke-width="3.3"/>
    <path data-hand="s" d="M100 113V32" stroke="#ffc56c" stroke-width="1.6"/></g>
    <circle cx="100" cy="100" r="4.2" fill="#ffc56c"/></svg>`;
}
function setDial(ms) {
  const hands = document.querySelectorAll("[data-hand]");
  if (!hands.length) return;
  const [h,m,s] = clock.format(ms).split(":").map(Number);
  const angles = {h:(h%12)*30 + m/2 + s/120, m:6*m+s/10, s:6*s};
  for (const hand of hands) hand.setAttribute("transform", `rotate(${angles[hand.dataset.hand]} 100 100)`);
}

const zone = "Europe/Warsaw";
const clock = new Intl.DateTimeFormat("pl-PL", {timeZone:zone, hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23"});
const day = new Intl.DateTimeFormat("pl-PL", {timeZone:zone, weekday:"long", day:"numeric", month:"long", year:"numeric"});

export function updateClocks() {
  const now = new Date();
  for (const dialHost of document.querySelectorAll("[data-clock-face]:empty")) dialHost.innerHTML = dial();
  setDial(now);
  const readout = document.querySelector("#wall-time");
  if (readout) readout.textContent = clock.format(now);
  const date = day.format(now);
  for (const field of document.querySelectorAll(".warsaw-date")) {
    if (field.textContent !== date) field.textContent = date;
  }
}
export function showConnection() {
  const indicator = document.querySelector("#network");
  indicator.dataset.online = String(navigator.onLine);
  indicator.textContent = navigator.onLine ? "Sieć dostępna" : "Bez połączenia";
}
