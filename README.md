# Takt

Pracownik loguje się, rozpoczyna i kończy zmianę. Przy każdej z tych czynności robi zdjęcie i pobiera lokalizację z dokładnością w metrach. Pulpit pokazuje status, licznik, godziny w strefie Europe/Warsaw i link do Google Maps. Początek i koniec zapisują się w PostgreSQL, a zdjęcia w prywatnym Supabase Storage.

Aplikacja działa jako PWA. Potwierdzenia pozostają na urządzeniu po utracie sieci i zamknięciu przeglądarki. Po powrocie połączenia aplikacja wysyła je w kolejności, także gdy pracownik rozpoczął i zakończył zmianę offline. Administrator przegląda historię zespołu, pobiera CSV i zarządza kontami. Pracownik ma dostęp do własnej historii.

- [Kopia danych i odtworzenie](docs/kopia-i-odtworzenie.md)
- [Historia, eksport CSV i konta pracowników](docs/panel-administratora.md)
- [Demonstracja mobilna i wyniki testów tygodnia 2](docs/tydzien-2.md)
- [Model bazy i diagram](docs/model.md)
- [Demonstracja logowania, makiety ekranów i lista operacji](docs/widoki-i-operacje.md)
- [Plan prac i backlog](docs/plan.md)

![Aktualny widok logowania Takt z zegarem czasu warszawskiego](docs/materialy/logowanie-takt.webp)

## Uruchomienie

### Gotowa paczka na Windows

Rozpakuj cały ZIP. Na komputerze otwórz `Takt/START_TAKT.cmd` i pozostaw jego okno otwarte. Jeśli karta nie otworzy się automatycznie, wpisz `http://127.0.0.1:8785`. Paczka dla Windows 10/11 x64 zawiera interpreter Pythona oraz biblioteki potrzebne do lokalnego HTTPS.

Aby korzystać z telefonu lub tabletu w tej samej sieci Wi-Fi, uruchom na komputerze `START_TELEFON.cmd`. Na urządzeniu zainstaluj wygenerowany lokalnie publiczny certyfikat, a następnie otwórz adres HTTPS z okna serwera. [Połączenie, instalacja PWA i zatrzymanie serwera](windows/INSTRUKCJA.txt)

### Projekt Supabase

1. Użyj projektu testowego `takt-dev`, w którym zastosowano sześć migracji i wdrożono funkcję takt-accounts, lub zastosuj pliki SQL z katalogu `supabase/migrations/` w swoim projekcie w kolejności nazw.
2. W ustawieniach **Authentication** zostaw włączone logowanie e-mailem i hasłem oraz wyłącz otwartą rejestrację użytkowników.
3. W **Authentication → Users** utwórz dwa konta testowe. Użyj adresów e-mail pod swoją kontrolą i ustaw hasła w panelu. Skopiuj UUID obu kont.
4. W **SQL Editor** dodaj profile, podstawiając UUID swoich kont testowych.

```sql
insert into public.profiles (id, display_name, role) values
  ('UUID_KONTA_PRACOWNIKA', 'Pracownik testowy', 'employee'),
  ('UUID_KONTA_ADMINA', 'Administrator testowy', 'admin');
```

Supabase Auth obsługuje sesje i hasła. Profilu i roli nie da się samodzielnie zapisać z poziomu przeglądarki. Migrację wykonuje się tylko raz. Przy późniejszych zmianach schematu używaj kolejnych plików migracji.

### Zarządzanie kontami na własnym projekcie

Po zastosowaniu migracji zaloguj się w Supabase CLI i w katalogu repozytorium wdroż funkcję przez `supabase functions deploy takt-accounts --project-ref TWOJ_IDENTYFIKATOR_PROJEKTU`. Konfiguracja wdrożenia znajduje się w `supabase/config.toml`. Funkcja sprawdza sesję za pomocą Supabase Auth oraz odczytuje aktywną rolę z profilu przy każdej operacji. Klucz administracyjny pobiera ze środowiska funkcji. W projekcie testowym `takt-dev` ten krok został już wykonany. Konta pracowników twórz na ekranie **Zespół**. Opcja **Usuń pracownika** wyłącza konto i przenosi je do **Usuniętych**. Historia i CSV zachowują wcześniejsze wpisy.

### Aplikacja webowa

Zainstaluj Node.js 22.12 lub nowszy. Pobierz repozytorium przez **Code → Download ZIP** i rozpakuj je albo wykonaj w PowerShellu:

```powershell
git clone https://github.com/vysotzzky/takt.git
cd takt
```

W folderze zawierającym `package.json` uruchom:

```powershell
npm ci
Copy-Item .env.example .env.local
```

W `.env.local` uzupełnij `VITE_SUPABASE_URL` i `VITE_SUPABASE_PUBLISHABLE_KEY` z panelu projektu. Przeglądarka korzysta z klucza `sb_publishable_…`. Zmienne z prefiksem `VITE_` są częścią kodu klienta, więc nie umieszczaj tam klucza `service_role`, `sb_secret_…` ani hasła bazy.

```powershell
npm run dev
```

Otwórz lokalny adres wypisany w konsoli, zwykle `http://localhost:5173`. Zaloguj się kontem testowym pracownika. Kliknij **Rozpocznij zmianę**, zrób zdjęcie obiektu testowego, pobierz lokalizację i zapisz potwierdzenie. Po zakończeniu zmiany jej czas i oba miejsca będą widoczne na pulpicie.

## Sprawdzenie zmian

```powershell
npm test
npm run build
```

Testy uruchamiają migrację w lokalnym PostgreSQL przez PGlite z odpowiednikami tabel Auth i Storage. Sprawdzają RLS, prywatność zdjęć, blokadę konta oraz unikatowość otwartej zmiany i powtórzonego potwierdzenia. Wynik logowania obu ról do projektu testowego i zrzuty ekranów opisano w [demonstracji](docs/widoki-i-operacje.md). W tym repozytorium używamy wyłącznie danych testowych.


Aby uruchomić kod z GitHuba za pomocą skryptów dla Windows, po uzupełnieniu zmiennych i wykonaniu `npm run build` skopiuj zawartość `dist` do `windows/aplikacja`. Skrypt komputerowy może skorzystać z systemowego Pythona. Do wersji z telefonem zainstaluj zależność w tym samym interpreterze przez `py -3 -m pip install cryptography==50.0.0` (Python 3.13). W gotowym ZIP-ie oba składniki są dołączone.


## Odbiór i ograniczenia

Po zbudowaniu aplikacji możesz powtórzyć test dwóch ról poleceniem `python scripts/test_offline.py --odbior`. Potrzebne są konta testowe i zmienne środowiskowe odczytywane przez [skrypt testowy](scripts/test_offline.py).

Pierwsze logowanie, synchronizacja, historia i eksport wymagają połączenia z Supabase. Poziom dokładności lokalizacji zależy od urządzenia i jego uprawnień. Kolejka offline jest przypisana do konta, adresu aplikacji i profilu przeglądarki. Usunięcie danych przeglądarki przed synchronizacją może usunąć zdjęcia i wpisy oczekujące na wysłanie. Instalacja PWA i zgody na sprzęcie fizycznym wymagają jeszcze potwierdzenia dla docelowych modeli.

### Kiedy zapis na telefonie trwa długo

Po ośmiu sekundach bez odpowiedzi pamięci urządzenia wybierz **Ponów zapis** w tym samym formularzu. Aplikacja użyje tej samej godziny, zdjęcia, lokalizacji i identyfikatora. Jeśli widzisz już **oczekujące potwierdzenia**, wpis jest na urządzeniu. Przy dostępie do sieci wybierz **Ponów synchronizację** i sprawdź historię.

Gdy po aktualizacji serwera Windows telefon nadal pokazuje starszy interfejs, dopisz `/telefon.html` do adresu HTTPS z okna serwera. Zachowaj ten sam adres IP, port i profil przeglądarki. Nie czyść danych witryny.
