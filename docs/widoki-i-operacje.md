# Widoki i operacje Takt

## Logowanie z tygodnia 1

Pracownik i administrator logują się e-mailem i hasłem. Po pobraniu aktywnego profilu aplikacja wyświetla nazwę i rolę. Przycisk wylogowania kończy sesję na bieżącym urządzeniu.

![Formularz logowania i widoki obu kont testowych](materialy/demo-logowania.png)

Zrzuty pochodzą z demonstracji z 26 listopada 2026 r. W obu sesjach po odświeżeniu strony nadal wyświetlał się właściwy profil. To samo zapytanie do tabeli profili zwróciło pracownikowi jeden wiersz, a administratorowi dwa. Po wylogowaniu i ponownym otwarciu strony oba konta zobaczyły formularz logowania. Po wyłączeniu samodzielnej rejestracji Supabase odrzucił próbę utworzenia nowego konta (HTTP 422, `signup_disabled`). [Szczegóły wcześniejszych testów RLS](https://github.com/vysotzzky/takt/pull/4)

## Makiety przygotowane w tygodniu 1

### Pracownik

Na początku pracownik widzi status „Poza pracą”. Przycisk „Rozpocznij zmianę” otwiera ekran potwierdzenia. Po zapisaniu zdjęcia i lokalizacji pulpit pokazuje czas rozpoczęcia, licznik i przycisk zakończenia. Zakończenie zmiany wymaga drugiego potwierdzenia. W razie utraty sieci ekran pozwoli ponowić zapis tego samego zdarzenia.

![Makiety pulpitu przed zmianą, licznika w pracy i potwierdzenia zdjęciem oraz lokalizacją](materialy/makieta-pracownika.png)

### Administrator

Historia pozwoli wybrać miesiąc i pracownika, otworzyć szczegóły potwierdzenia oraz pobrać CSV. Miejsce zdarzenia otworzy się z linku do Google Maps. W widoku zespołu administrator będzie mógł utworzyć i edytować konto, zablokować je, przywrócić dostęp lub rozpocząć reset hasła.

![Makiety historii zmian i zarządzania zespołem](materialy/makieta-administratora.png)

## Operacje dostępne w tygodniu 1

| Operacja | Interfejs | Wynik |
| --- | --- | --- |
| Logowanie | Supabase Auth, `signInWithPassword` | Sesja użytkownika po podaniu prawidłowego e-maila i hasła. |
| Odtworzenie sesji | Supabase Auth, `getSession`, następnie odczyt profilu | Po odświeżeniu wraca widok aktywnego konta. |
| Pobranie profilu | Data API, `GET /rest/v1/profiles` | Aplikacja wybiera bieżący profil. RLS ogranicza także zapytania bez filtra po użytkowniku. |
| Wylogowanie | Supabase Auth, `signOut({ scope: "local" })` | Powrót do formularza logowania na bieżącym urządzeniu. |

## Rejestracja zmiany w tygodniu 2

| Operacja | Interfejs | Wynik |
| --- | --- | --- |
| Odczyt ostatniej zmiany | Data API, shifts z powiązanymi evidence | Status, licznik, godziny i linki do Google Maps pozostają dostępne po odświeżeniu strony. |
| Zdjęcie | Przeglądarka, getUserMedia | Po kliknięciu aparatu pracownik zatwierdza pojedynczą klatkę JPEG. Ścieżka dźwiękowa jest wyłączona. |
| Lokalizacja | Przeglądarka, getCurrentPosition | Jednorazowy odczyt szerokości, długości i deklarowanej dokładności w metrach. |
| Przesłanie zdjęcia | Supabase Storage, bucket takt-evidence | Aktywny pracownik zapisuje JPEG we własnym katalogu pod identyfikatorem zdarzenia. |
| Początek lub koniec | Data API, RPC record_captured_shift | Baza sprawdza konto i zdjęcie, po czym zapisuje zmianę i potwierdzenie w jednej transakcji. Czas potwierdzenia i czas jego odbioru w bazie są rejestrowane osobno. |
| Ponowienie | Stały identyfikator zapisany na urządzeniu | Utrata odpowiedzi z serwera pozwala ponowić ten sam zapis. Po naciśnięciu zapisu kolejka IndexedDB przechowuje potwierdzenie po odświeżeniu. |

Pierwsze logowanie i pobranie stanu wymagają internetu. Potem oba potwierdzenia można zapisać offline. Szczegóły synchronizacji i sprzątania plików opisano w [raporcie](tydzien-2.md).

## Panel zespołu w tygodniu 3

| Operacja | Interfejs | Wynik |
| --- | --- | --- |
| Historia i eksport | RPC shift_history | Wiersze widoczne zgodnie z RLS. Lista i CSV używają tych samych filtrów i kolejności. |
| Zdjęcie potwierdzenia | Storage download | Zalogowana osoba pobiera prywatny plik zgodnie z zasadami odczytu zdjęć. |
| Tworzenie i edycja pracownika | Funkcja takt-accounts | Konto logowania i profil zmieniają się w ramach transakcji Auth. |
| Blokada i przywrócenie | Funkcja takt-accounts | Uprawnienia konta zmieniają się przy zachowaniu wpisów czasu pracy. |
| Reset dostępu | Funkcja takt-accounts | Administrator ustawia nowe hasło pracownika. |
