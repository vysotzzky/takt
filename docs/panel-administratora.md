# Takt – historia i zarządzanie pracownikami

## Historia

Po zalogowaniu administrator otwiera widok **Historia**. Widzi zmiany całego zespołu. Może wybrać miesiąc oraz pracownika, również osobę z zablokowanym kontem. Pracownik otwiera własną historię obok zakładki **Moja zmiana**. Na projekcie testowym przykładowe zmiany z poprzedniego etapu są w listopadzie 2026.

Zmiana jest przypisana do miesiąca rozpoczęcia w strefie Europe/Warsaw, również gdy kończy się następnego miesiąca. Długość zmiany jest różnicą czasu rzeczywistego od początku do końca, z uwzględnieniem zmiany czasu. Otwarta zmiana otrzymuje status „W pracy”. Przy potwierdzeniach można wyświetlić zdjęcie i dokładność lokalizacji oraz otworzyć miejsce w Google Maps.

**Pobierz CSV** eksportuje wszystkie zgodne z filtrami wiersze. Plik używa średnika i UTF-8 z BOM dla polskiego Excela. Zawiera nazwę pracownika, godziny, długość zmiany, status i dane miejsca dla obu potwierdzeń. Zdjęcia pozostają w prywatnym zasobniku.

## Konta

| Operacja w zakładce Zespół | Co się zmienia |
| --- | --- |
| Dodaj pracownika | Powstaje konto logowania oraz powiązany profil z rolą pracownika. |
| Edytuj | Administrator zmienia nazwę wyświetlaną lub e-mail do logowania. Historia pozostaje związana z tym samym kontem. |
| Zablokuj | Supabase blokuje logowanie, a reguły bazy odbierają dostęp do danych. Dotychczasowe zmiany pozostają w historii zespołu. |
| Przywróć | Pracownik odzyskuje możliwość logowania i dostępu do swoich danych. |
| Resetuj dostęp | Administrator ustawia nowe hasło. Przy kolejnym logowaniu pracownik wpisuje to hasło. |

Operacje na kontach wymagają internetu, ważnej sesji i aktywnego profilu administratora. Funkcja serwerowa dopuszcza wyłącznie zarządzanie pracownikami. Publiczna rejestracja pozostaje wyłączona. Dane już zapisane na odłączonym urządzeniu pozostają lokalne, a ich synchronizacja wymaga aktywnego konta i połączenia.

## Jak usunąć pracownika

1. Poproś pracownika o zakończenie zmiany i synchronizację oczekujących potwierdzeń. Serwer odrzuci próbę usunięcia osoby z otwartą zmianą.
2. W zakładce **Zespół** wybierz **Usuń pracownika**. Sprawdź nazwę i adres e-mail w oknie potwierdzenia. Wybierz **Anuluj** albo potwierdź usunięcie.
3. Po usunięciu konto traci dostęp i znika z bieżącej listy. Zdjęcia oraz zmiany zachowują powiązanie z profilem. W filtrze historii osoba ma dopisek „usunięty z zespołu”. Jej adres e-mail pozostaje zajęty.
4. Aby ponownie włączyć konto, wybierz **Zespół → Usunięci → Przywróć do zespołu**. Potwierdź przywrócenie. Konto stanie się aktywne, także jeśli przed usunięciem było zablokowane.
