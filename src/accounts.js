import { fetchEmployees } from "./report.js";

const titles = {remove:"Usunąć pracownika z zespołu?",unarchive:"Przywrócić pracownika do zespołu?",create:"Nowy pracownik",edit:"Edycja pracownika",reset:"Ustawienie nowego hasła",block:"Blokada konta",restore:"Przywrócenie konta"};
const messages = {
  open_shift:"Pracownik ma otwartą zmianę. Najpierw zakończ zmianę i zsynchronizuj wpisy.",
  refresh_team:"Stan konta uległ zmianie. Zamknij okno i odśwież listę.",
  admin_only:"Ta operacja wymaga aktywnego konta administratora.",employee_only:"Wybierz konto pracownika.",
  sign_in:"Sesja wygasła. Zaloguj się ponownie.",email_unavailable:"Ten adres e-mail jest już używany lub niedostępny.",
  password:"Wybierz silniejsze hasło: co najmniej 12 znaków i maksymalnie 72 bajty.",
  identity:"Sprawdź nazwę pracownika i adres e-mail.",auth_change:"Supabase odrzucił zmianę. Sprawdź wprowadzone dane."};

export function mountAccounts(host,client) {
  host.replaceChildren(document.querySelector("#team-view").content.cloneNode(true));
  const get = s => host.querySelector(s);
  const list = get(".people"), info = get(".view-status"), dialog = get("dialog"), form = dialog.querySelector("form");
  const submit = form.querySelector('[type="submit"]'), cancel = form.querySelector(".cancel"), feedback = form.querySelector(".feedback");
  const name = form.elements.namedItem("name"), email = form.elements.namedItem("email"), password = form.elements.namedItem("password");
  const refresh = get(".reload-team");
  const archived = get(".archived-toggle");
  let showArchived = false;
  let alive = true, version = 0, operation = null, selected = null, saving = false, formId = 0;
  async function api(payload) {
    const {data,error} = await client.functions.invoke("takt-accounts",{body:payload});
    if (error) {
      const body = await error.context?.json?.().catch(() => null);
      throw new Error(messages[body?.code] || "Nie udało się potwierdzić operacji. Sprawdź połączenie i odśwież listę.");
    }
    return data;
  }
  async function open(action, person = null) {
    const ticket = ++formId;
    operation = action; selected = person;
    form.reset(); feedback.textContent = ""; submit.disabled = false;
    dialog.querySelector("h3").textContent = titles[action];
    const identity = ["create","edit"].includes(action);
    const secret = ["create","reset"].includes(action);
    for (const field of [name,email]) { field.closest("label").hidden = !identity; field.disabled = !identity; }
    password.closest("label").hidden = !secret; password.disabled = !secret;
    if (identity) name.value = person?.display_name || "";
    const details = form.querySelector(".context");
    const explanation = {
      remove:"Pracownik straci dostęp do aplikacji. Jego zmiany i zdjęcia pozostaną w historii. Konto możesz przywrócić w sekcji „Usunięci”.",
      unarchive:"Konto wróci do zespołu. Pracownik odzyska możliwość logowania.",
      block:"Po zapisaniu pracownik utraci dostęp do danych i rejestracji zmian.",restore:"Pracownik ponownie uzyska dostęp do aplikacji.",reset:"Podane hasło zastąpi dotychczasowe."};
    details.textContent = person ? person.display_name + (explanation[action] ? " · "+explanation[action] : "") : "";
    submit.classList.toggle("danger", action === "remove");
    submit.textContent = {remove:"Usuń pracownika",unarchive:"Przywróć do zespołu",create:"Utwórz konto",edit:"Zapisz zmiany",reset:"Zmień hasło",block:"Zablokuj konto",restore:"Przywróć konto"}[action];
    dialog.showModal();
    if (action === "edit" || action === "remove") {
      submit.disabled = true; feedback.textContent = "Pobieranie adresu e-mail…";
      try {
        const data = await api({action:"details",id:person.id});
        if (!alive || ticket !== formId || !dialog.open) return;
        if (action === "edit") email.value = data.email;
        else details.textContent = person.display_name + " (" + data.email + ") · " + explanation.remove;
        feedback.textContent = ""; submit.disabled = false;
      } catch (e) { if (alive && ticket === formId) feedback.textContent = e.message; }
    }
  }
  function personCard(person) {
    const card = document.createElement("article"); card.className = "shift-card";
    const title = document.createElement("h3"); title.textContent = person.display_name;
    const state = document.createElement("p");
    state.textContent = person.archived_at ? "Usunięto z zespołu" : person.is_active ? "Konto aktywne" : "Konto zablokowane";
    const actions = document.createElement("div"); actions.className = "actions";
    const rows = person.archived_at ? [["unarchive","Przywróć do zespołu"]] : [
      ["edit","Edytuj"],
      person.is_active ? ["block","Zablokuj"] : ["restore","Przywróć"],
      ["reset","Resetuj dostęp"],
      ["remove","Usuń pracownika"],
    ];
    for (const [action,label] of rows) {
      const button = document.createElement("button"); button.type = "button"; button.className = action === "remove" ? "secondary remove-person" : "secondary"; button.textContent = label;
      button.onclick = () => open(action,person); actions.append(button);
    }
    const heading = document.createElement("div"), details = document.createElement("div");
    heading.className = "person-head";
    const mark = document.createElement("span");
    mark.className = "person-mark"; mark.setAttribute("aria-hidden","true");
    mark.textContent = person.display_name.trim().slice(0,1).toLocaleUpperCase("pl");
    details.append(title,state); heading.append(mark,details);
    card.append(heading,actions); return card;
  }
  async function reload(message = "") {
    const ticket = ++version; refresh.hidden = true; info.textContent = message || "Pobieranie zespołu…";
    try {
      const people = await fetchEmployees(client);
      if (!alive || ticket !== version) return;
      const visible = people.filter(person => Boolean(person.archived_at) === showArchived);
      const removedCount = people.filter(person => person.archived_at).length;
      archived.textContent = showArchived ? "Wróć do zespołu" : "Usunięci (" + removedCount + ")";
      list.replaceChildren(...visible.map(personCard));
      const empty = showArchived ? "Brak usuniętych pracowników." : "Brak kont pracowników.";
      info.textContent = message || (visible.length ? "" : empty);
    } catch { if (alive && ticket === version) { info.textContent = (message ? message+" " : "") + "Nie udało się wczytać listy."; refresh.hidden = false; } }
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (saving || submit.disabled) return;
    const payload = {action:operation};
    if (selected) payload.id = selected.id;
    if (!name.disabled) { payload.name = name.value.trim(); payload.email = email.value.trim(); }
    if (!password.disabled) payload.password = password.value;
    saving = true; submit.disabled = true; cancel.disabled = true; feedback.textContent = "Zapisywanie…";
    try {
      await api(payload);
      if (!alive) return;
      dialog.close();
      if (operation === "unarchive") {
        showArchived = false;
        get(".add-person").hidden = false;
      }
      reload(operation === "remove" ? "Usunięto pracownika z zespołu." : "Zapisano zmiany.");
    } catch (e) { if (alive) feedback.textContent = e.message; }
    finally { saving = false; submit.disabled = false; cancel.disabled = false; }
  };
  archived.onclick = () => {
    showArchived = !showArchived;
    get(".add-person").hidden = showArchived;
    list.replaceChildren();
    archived.textContent = showArchived ? "Wróć do zespołu" : "Usunięci";
    reload();
  };
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onclose = () => { formId++; form.reset(); password.value = ""; };
  cancel.onclick = () => dialog.close(); get(".add-person").onclick = () => open("create"); refresh.onclick = () => reload();
  reload();
  return () => { alive = false; formId++; if (dialog.open) dialog.close(); };
}
