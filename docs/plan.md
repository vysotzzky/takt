# Plan prac

Postęp prac jest widoczny na [publicznej tablicy Takt](https://github.com/users/vysotzzky/projects/2/views/1) oraz w [zadaniach repozytorium](https://github.com/vysotzzky/takt/issues).

## Tydzień 1

- [x] Opublikować repozytorium, README, plik ignorowanych danych i instrukcję uruchomienia.
- [x] Utworzyć tablicę GitHub Projects i powiązać ją z repozytorium.
- [x] Wgrać migrację PostgreSQL z tabelami profili, zmian i potwierdzeń oraz prywatnym Storage.
- [x] Zaprojektować role i przetestować dostęp do danych przez RLS.
- [x] Przygotować makiety głównych widoków i listę operacji.
- [x] Skonfigurować konta testowe. Potwierdzić logowanie i wylogowanie obu ról oraz blokadę publicznej rejestracji.
- [x] Udostępnić [demonstrację i makiety](widoki-i-operacje.md), [diagram bazy](model.md) i [raport testów uprawnień](test-logowania-i-rls.md).

## Tydzień 2

- [x] Dodać pulpit pracownika, start i koniec zmiany oraz licznik.
- [x] Zebrać zdjęcie z aparatu, lokalizację, dokładność i czas potwierdzenia dla początku oraz końca zmiany.
- [x] Powiązać prywatny plik JPEG z potwierdzeniem w PostgreSQL.
- [x] Rozszerzyć ponowienie w otwartym formularzu o trwałą kolejkę po zamknięciu strony i obsługę osieroconych plików.
- [x] Dodać PWA oraz lokalny dostęp HTTPS. Sprawdzić pełną zmianę z utratą sieci w Chromium w emulacji telefonu oraz układ na tablecie i komputerze. Udostępnić demonstrację.
- [ ] Odbiór na sprzęcie: sprawdzić instalację z menu i systemowe uprawnienia na fizycznym Androidzie oraz iPhonie.

## Tydzień 3

- [x] Dodać historię, filtry i eksport CSV.
- [x] Dodać operacje administratora: tworzenie i edycję kont, blokadę, przywrócenie i reset dostępu.
- [x] Sprawdzić RLS i Storage na prawdziwym projekcie testowym oraz wykonać testy pełnego przepływu.
- [x] Uzupełnić instrukcję, wykonać demo i zapisać dalsze zadania.

Każda większa zmiana ma własne Issue, branch i Pull Request. W opisie PR umieść wynik testu lub krótki zrzut z danymi testowymi; po połączeniu gałęzi zamknij Issue przez składnię `Closes #numer`. Podsumowanie tygodnia obejmuje gotowe funkcje, blokery i następny krok.

## Podsumowania do kontroli postępów

| Etap | Co działa i gdzie to sprawdzić | Co pozostało po pokazie |
| --- | --- | --- |
| Tydzień 1 | [Logowanie obu ról, RLS i makiety](widoki-i-operacje.md), [diagram tabel z sesjami Auth](model.md). | Po uruchomieniu bazy następnym etapem była pełna rejestracja zmiany. |
| Tydzień 2 | [Zdjęcia, lokalizacja, czas i ponowienie zapisu po utracie sieci](tydzien-2.md). | Następny etap obejmował panel administratora. Instalacja na fizycznych telefonach pozostaje do sprawdzenia. |
| Tydzień 3 | [zarządzanie kontami](panel-administratora.md), [procedura kopii i odtworzenia](kopia-i-odtworzenie.md). | Pozostaje [próba na fizycznych telefonach](https://github.com/vysotzzky/takt/issues/2). |

Logowanie, zapis oraz eksport sprawdzono ponownie po przebudowie interfejsu. Na telefonie nawigacja znajduje się nad treścią, a na komputerze w panelu bocznym. Materiały demonstracyjne zawierają wyłącznie dane testowe.
