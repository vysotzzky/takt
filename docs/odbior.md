# Odbiór końcowy Takt

**2 grudnia 2026 r.** Na projekcie demonstracyjnym `takt-dev` sprawdzono przejście od rejestracji zmiany przez pracownika do pobrania jej przez administratora. Dane kont, lokalizacja i obraz z kamery były testowe. Żądania aplikacji trafiły do działających usług Auth, PostgreSQL, Storage i funkcji raportowej.

[Pokaz przebiegu (MP4)](materialy/pokaz-koncowy.mp4) · [CSV z demonstracji](materialy/zmiana-testowa.csv)

## Co pokazać opiekunowi

1. Na koncie **Pracownik testowy** otwórz **Moja zmiana**. Wybierz **Rozpocznij zmianę**, zrób zdjęcie obiektu testowego, pobierz lokalizację i zapisz. Sprawdź status **W pracy**. Zakończ zmianę z drugim zdjęciem i lokalizacją.
2. Na koncie **Administrator testowy** otwórz **Historia**, wybierz **grudzień 2026** i **Pracownik testowy**. Wpis z 2 grudnia o 22:11:55 ma dwa potwierdzenia. Otwórz zdjęcie przy początku lub końcu i sprawdź link do Google Maps.
3. Kliknij **Pobierz CSV**. W przykładzie początek to 22:11:55, koniec 22:11:57 (Europe/Warsaw), a wykazany czas pracy wynosi 00:00:01. Licznik podaje pełne sekundy obliczone przed sformatowaniem obu godzin. W pliku są też wcześniejsze próby testowe, w tym zmiana zamknięta po przerwaniu poprzedniego testu. Zakładka **Zespół** służy do zakładania kont, edycji, blokady, przywrócenia oraz ustawienia nowego hasła.

## Wyniki sprawdzenia

| Próba | Zaobserwowany wynik |
| --- | --- |
| Uruchomienie z czystej kopii GitHuba | Instalacja zależności z pliku blokady, trzy testy Node i kompilacja produkcyjna zakończyły się powodzeniem. |
| Logowanie | Aplikacja odrzuciła błędne hasło. Obie role zalogowały się i wylogowały. W ustawieniach Auth otwarta rejestracja była wyłączona. |
| Początek i koniec bez internetu | PWA zapamiętała dwa wpisy. Między nimi zamknięto kartę i otworzono ją ponownie bez internetu. |
| Ponowienie po utracie odpowiedzi serwera | Po przyjęciu początku przerwano odpowiedź API. Po synchronizacji baza zawierała dla tej próby jedną zamkniętą zmianę, dwa potwierdzenia i dwa odrębne prywatne JPEG-i. |
| Zdjęcia, miejsce i uprawnienia | Administrator otworzył oba JPEG-i. Obie lokalizacje miały testową dokładność 9 m. W odrębnej transakcji z rolą drugiego aktywnego pracownika baza zwróciła jego własny profil oraz zero wierszy badanej cudzej zmiany, potwierdzeń i zdjęcia. |
| Historia i eksport | Administrator ustawił miesiąc i pracownika, pobrał CSV i porównał czasy, długość, status, dokładność oraz obydwa linki z nową zmianą. W eksporcie było 9 kolumn. |
| Urządzenia | Chromium przeszedł próbę przy szerokościach 360, 390, 768 i 1366 px, włącznie z otwarciem PWA bez sieci. Aparat i pozycja były symulowane. |
| Zarządzanie kontami | 1 grudnia sprawdzono na koncie demonstracyjnym utworzenie, edycję, blokadę, przywrócenie i reset hasła. Po blokadzie już otwarta sesja utraciła dostęp do danych serwera. [Zmiany i opis testów](https://github.com/vysotzzky/takt/pull/13) |

## Jak powtórzyć test

Przygotuj odrębny projekt testowy lub użyj uzgodnionego projektu `takt-dev`. Wybierz pracownika bez otwartej zmiany, z unikalną wśród kont testowych nazwą wyświetlaną, oraz administratora. Test zapisuje jedną zmianę i dwa JPEG-i. Nie uruchamiaj go na rzeczywistych danych kadrowych.

1. Skonfiguruj `.env.local` według README. Wykonaj `npm ci`, `npm test` oraz `npm run build`.
2. Zainstaluj Python 3.10+ oraz zależności: `python -m pip install playwright tzdata`, następnie `python -m playwright install chromium`.
3. W lokalnym środowisku testowym ustaw `TAKT_TEST_EMAIL`, `TAKT_TEST_PASSWORD`, `TAKT_ADMIN_EMAIL`, `TAKT_ADMIN_PASSWORD` i `TAKT_SUPABASE_URL`. Adres projektu musi odpowiadać kompilacji. Dane logowania przechowuj prywatnie, poza repozytorium.
4. Zatrzymaj poprzedni lokalny serwer na porcie 8785. Uruchom `python scripts/test_offline.py --odbior`. Wynikiem są komunikaty `PASS`, zrzuty i zweryfikowany CSV w katalogu podanym przez skrypt. Opcjonalne zmienne to `TAKT_TEST_CHROMIUM` (ścieżka do Chromium) i `TAKT_E2E_OUTPUT` (katalog wyników).

## Bezpieczeństwo

Przegląd historii Git i kompilacji pod kątem danych dostępowych nie wykazał haseł kont demonstracyjnych, kluczy serwerowych ani prywatnych certyfikatów. Publiczny klient dostaje adres projektu i przeznaczony dla przeglądarki klucz publishable. W bazie włączono RLS na profilach, zmianach, potwierdzeniach i obiektach Storage. Zasobnik zdjęć jest prywatny. Supabase Security Advisor zgłosił jedno ostrzeżenie: ochrona przed użyciem haseł znanych z wycieków jest wyłączona.

## Dalsze prace

Przed użyciem z rzeczywistym zespołem pozostają trzy zadania.

- Instalacja, zgody na aparat i lokalizację oraz ponowienie zapisu na fizycznym iPhonie i Androidzie w docelowej sieci Wi-Fi.
- Próbne odtworzenie bazy oraz JPEG-ów na osobnym projekcie. [Procedura kopii i kontroli](kopia-i-odtworzenie.md)
- Wybór docelowego hostingu z zaufanym HTTPS, ustalenie czasu przechowywania zdjęć i lokalizacji oraz decyzja o włączeniu kontroli haseł z wycieków.

Wersja demonstracyjna działa w ramach organizacji obsługiwanej przez jeden projekt Supabase. Pierwsze logowanie, zarządzanie zespołem i raporty wymagają internetu.
