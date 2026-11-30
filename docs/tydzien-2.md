# Tydzień 2 · rejestracja zmiany i PWA

Pracownik może rozpocząć i zakończyć zmianę po wcześniejszym zalogowaniu, również podczas przerwy w połączeniu. Przy każdym zdarzeniu robi zdjęcie, pobiera lokalizację z dokładnością i zatwierdza zapis. Godziny na ekranie są w strefie Europe/Warsaw.

![Kolejne widoki z demonstracji: aparat, aktywna zmiana bez sieci i zsynchronizowana zakończona zmiana](materialy/tydzien-2.webp)

## Co dzieje się po utracie połączenia

1. Aplikacja zapisuje JPEG, pozycję, godzinę oraz identyfikator zdarzenia w IndexedDB przed pierwszą próbą przesłania. Każde konto ma własną kolejkę.
2. Po zamknięciu i ponownym otwarciu aplikacji ten sam profil przeglądarki odtwarza pulpit i oczekujące wpisy. Pierwsze logowanie, pobranie pulpitu i przygotowanie plików PWA wymagają sieci. Do odtworzenia konta offline potrzebna jest ważna sesja.
3. Po powrocie sieci otwarta aplikacja wysyła zdarzenia w kolejności. JPEG trafia do prywatnego Supabase Storage. Transakcja w PostgreSQL zatwierdza zdarzenie i zmianę. Lokalna kopia oczekującego zdjęcia jest usuwana po potwierdzeniu.
4. Jeśli urządzenie utraci odpowiedź, następna próba rozpozna już zapisany identyfikator. Konflikt z inną zmianą lub nieprawidłowa godzina pozostaje widoczna do decyzji pracownika. Odrzucenie konfliktowego wpisu wymaga połączenia. Serwer pozwala usunąć tylko własny plik wskazany do odrzucenia i blokuje późniejsze użycie tej ścieżki.

## Wynik demonstracji z 30 listopada 2026

| Próba | Zaobserwowany wynik |
| --- | --- |
| Logowanie do takt-dev i początek zmiany bez internetu | Konto testowe uzyskało status „W pracy”. Licznik zaczął liczyć, a pulpit pokazał jedno oczekujące potwierdzenie. |
| Zamknięcie karty, nowe otwarcie bez sieci, zakończenie | PWA odtworzyła pulpit. Po drugim zdjęciu i lokalizacji wyświetliła „Poza pracą” oraz dwa oczekujące wpisy. |
| Przerwanie odpowiedzi po przyjęciu początku przez prawdziwe API | Ponowienie dostarczyło koniec zmiany. Baza zawierała jedną zamkniętą zmianę, dwa różne potwierdzenia i dwa prywatne pliki JPEG dla tej próby. |
| Strefa czasowa i znaczniki czasu | Test licznika obejmuje zmianę czasu w Warszawie. Czas zdarzenia jest zapisywany odrębnie od odbioru. |
| Mobilny ekran i PWA | Chromium otworzył aplikację offline, odczytał manifest oraz ikony i nie zgłosił błędów instalowalności. Sprawdzono szerokości 360, 390, 768 i 1366 px. |
| Ograniczenie testu | Aparat i lokalizacja były symulowane. Instalacja z menu i zgody systemowe na fizycznym iPhonie i Androidzie pozostają do odbioru. |

## Jak powtórzyć test

Uruchom `npm ci`, `npm test` i `npm run build` po uzupełnieniu lokalnych zmiennych Supabase. Przygotuj osobne testowe konto pracownika bez otwartej zmiany. Test utworzy na nim jedną zakończoną zmianę z fikcyjną lokalizacją i grafiką testową. W Pythonie zainstaluj Playwright i jego Chromium (`python -m pip install playwright`, `python -m playwright install chromium`). Ustaw prywatne zmienne środowiska `TAKT_TEST_EMAIL`, `TAKT_TEST_PASSWORD` oraz `TAKT_SUPABASE_URL` zgodny z kompilacją. Następnie uruchom `python scripts/test_offline.py` przy wolnym porcie 8785. Skrypt wypisze wynik i katalog zrzutów. Instrukcja ręcznej próby na telefonie jest w [paczce dla Windows](../windows/INSTRUKCJA.txt).

Kolejny etap obejmuje panel administratora, historię, filtrowanie i eksport CSV.
