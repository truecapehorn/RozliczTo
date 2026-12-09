Stwórz nowoczesną aplikację wieloplatformową (na systemy Windows oraz Android) do rozliczania rachunków opłacanych dla rodziców.

Kontekst działania:
Opłacam różne rachunki za rodziców, a oni zwracają mi pieniądze po przekroczeniu pewnego progu/kwoty (np. 500 zł lub 1000 zł, lub w dowolnym momencie — próg może być dowolny, a najważniejsze jest bieżące saldo do zwrotu). Chcę mieć wygodny dostęp do danych na komputerze z Windows oraz na telefonie z Androidem, ze wspólną bazą danych na Dysku Google.

Wymagania funkcjonalne:

1. Formularz dodawania wpisów:
   - Typ operacji: "Opłata" (rachunek zapłacony przeze mnie dla rodziców) lub "Zwrot" (oddane przez rodziców pieniądze).
   - Opis: pole tekstowe z funkcją podpowiadania / szybkiego wyboru z wcześniej już wpisanych opisów (np. "gaz familijna", "prąd siekiewicza" itp.), aby nie wpisywać ich za każdym razem od nowa.
   - Suma: kwota w PLN (np. z obsługą groszy / przecinka lub kropki).
   - Data: domyślnie wstawiana automatycznie bieżąca data, z możliwością ręcznej zmiany w razie potrzeby.

2. Zlecenia stałe:
   - Osobna sekcja / możliwość zarządzania zleceniami stałymi (np. powtarzalne rachunki/opłaty).
   - Każdy wpis zlecenia stałego powinien zawierać: opis, sumę oraz datę (np. datę wykonania / startu / cykliczności — zadbaj o intuicyjną obsługę tego pola).
   - Możliwość łatwego dodawania, edycji, usuwania oraz (opcjonalnie) szybkiego zaksięgowania zlecenia stałego jako operacji.

3. Dashboard (ekran główny):
   - Wyraźnie widoczna aktualna wartość / saldo opłaconych rachunków do zwrotu przez rodziców (uwzględniająca opłaty i odjęte zwroty).
   - Dodatkowe czytelne podsumowania (np. suma opłat w bieżącym okresie, suma otrzymanych zwrotów, szybkie przyciski dodania opłaty / zwrotu).

4. Przeglądanie operacji w cyklach:
   - Filtrowanie / przeglądanie historii operacji w cyklach:
     * miesięcznym,
     * kwartalnym,
     * rocznym,
     * wszystkie.
   - Możliwość przełączania konkretnego okresu (np. bieżący miesiąc / poprzedni miesiąc, kwartał, rok).

5. Eksport do PDF:
   - Eksport zestawienia operacji dla wybranego cyklu (miesięcznego, kwartalnego, rocznego, wszystkich) do czytelnego pliku PDF (z podsumowaniem kwot, saldem i listą pozycji).

6. Baza danych na Dysku Google (Windows + Android):
   - Aplikacja ma korzystać z bazy danych / pliku danych przechowywanego na Dysku Google, tak aby dane były spójne na Windows i Androidzie.
   - Zaproponuj i zaimplementuj najbardziej niezawodne podejście (np. synchronizacja pliku JSON/SQLite przez Google Drive API / OAuth lub aplikacja webowa/PWA z integracją Google Drive / backendem w Google Apps Script — wyjaśnij krótko wybór i krok po kroku opisz konfigurację, w tym klucze/uprawnienia Google Cloud, jeśli są potrzebne).

7. Wygląd i UX:
   - Nowoczesny, przejrzysty interfejs dopasowany zarówno do ekranu komputera (Windows), jak i ekranu dotykowego telefonu (Android).
   - Przełącznik motywu: tryb ciemny (Dark Mode) oraz tryb jasny (Light Mode) do wyboru (z zapamiętaniem wyboru).

Dodatkowo:
- Na start zaproponuj najlepszy stos technologiczny pod Windows + Android + Dysk Google (np. Flutter, .NET MAUI, React/PWA + opakowanie lub inne nowoczesne rozwiązanie), wyjaśnij dlaczego ten wybór jest praktyczny i podaj strukturę projektu oraz instrukcję uruchomienia i zbudowania aplikacji na oba systemy.
- Kod pisz czysto, modularnie i z komentarzami w języku polskim (interfejs aplikacji również po polsku).