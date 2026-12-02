# Kopia danych i odtworzenie Takt

CSV z zakładki **Historia** służy do rozliczenia czasu. Do odtworzenia Takt potrzebne są również konta Auth, profile, zmiany, potwierdzenia, prywatne pliki JPEG i konfiguracja projektu.

## Wykonanie kopii

1. Wybierz godzinę, w której nikt nie zapisuje zmian. Poproś osoby używające aplikacji offline, aby otworzyły ją z internetem i zaczekały na opróżnienie kolejki. Zapisz datę kopii, identyfikator projektu, liczbę zmian i potwierdzeń oraz wersję kodu z GitHuba.
2. Użyj komputera z dostępem administracyjnym do swojego projektu, Supabase CLI i Dockerem. Utwórz chroniony folder poza repozytorium i uruchom w nim polecenia z aktualnej instrukcji Supabase **Backup and Restore using the CLI**. W części „Backup database” wykonaj trzy zrzuty: role do `roles.sql`, schemat do `schema.sql` oraz dane do `data.sql`. Użyj połączenia do bazy z panelu **Connect**. Uwzględnij Auth oraz własne definicje w schematach Auth i Storage, w szczególności wyzwalacz profili i polityki zdjęć. Zachowaj pliki migracji i wersję kodu. [Instrukcja kopii i odtworzenia](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
3. Pobierz oddzielnie wszystkie obiekty z prywatnego zasobnika `takt-evidence`. Przy małej bazie demonstracyjnej otwórz **Storage → takt-evidence**, zapisz JPEG-i i zachowaj foldery pracowników oraz oryginalne nazwy. Każde `evidence.photo_path` ma odpowiadać ścieżce w kopii. Przy większej bazie można skopiować zasobnik klientem S3. [Zakres kopii Supabase](https://supabase.com/docs/guides/platform/backups)
4. Zapisz oddzielnie ustawienia Auth (logowanie e-mailem, wyłączenie rejestracji), ustawienia prywatności zasobnika oraz sposób wdrożenia funkcji `takt-accounts`. Przechowuj kopię w zaszyfrowanym miejscu dostępnym dla opiekuna projektu. Hasła bazy oraz klucze serwerowe przechowuj w menedżerze sekretów.

## Kontrola kopii

W SQL Editor uruchom zapytanie i porównaj wynik z liczbą JPEG-ów. Dla każdej zapisanej zmiany oczekuj zdjęcia rozpoczęcia, a dla zamkniętej również zdjęcia zakończenia. Plik przesłany przed przerwaniem zapisu może tymczasowo występować bez powiązania.

```sql
select
  (select count(*) from public.profiles) as profile,
  (select count(*) from public.shifts) as zmiany,
  (select count(*) from public.evidence) as potwierdzenia,
  (select count(*) from storage.objects where bucket_id = 'takt-evidence') as obiekty,
  (select count(*) from public.evidence e
   where not exists (
     select 1 from storage.objects o
     where o.bucket_id = 'takt-evidence' and o.name = e.photo_path
   )) as brakujace_obiekty;
```

Oczekiwana wartość `brakujace_obiekty` wynosi zero. Sprawdź również, czy lokalne pliki otwierają się jako JPEG. Sam wynik zapytania potwierdza wpisy w katalogu Storage, a nie zawartość plików.

## Próba odtworzenia

1. Przygotuj osobny, pusty projekt testowy. Zawsze sprawdź jego identyfikator przed odtworzeniem. Według instrukcji Supabase wczytaj role, schemat i dane przy użyciu `psql` z zatrzymaniem po błędzie. Odtwórz własne polityki Storage i wyzwalacz Auth z wersji odpowiadającej kopii, jeśli zrzut ich nie zawiera. Porównaj stan z pięcioma migracjami repozytorium.
2. Wgraj JPEG-i do prywatnego `takt-evidence` pod tymi samymi ścieżkami. Przy przenoszeniu między projektami użyj procedury transferu obiektów Storage z instrukcji Supabase. Przywróć ustawienia i wdróż `takt-accounts` na nowym projekcie.
3. Zbuduj lokalną aplikację z adresem i kluczem publicznym projektu odtworzeniowego. Uruchom powyższe zapytanie, porównaj liczby, zaloguj oba konta testowe, otwórz oba zdjęcia wybranej zmiany i pobierz CSV. Zapisz datę oraz wynik próby. Próbne odtworzenie całego projektu pozostaje zadaniem eksploatacyjnym.
