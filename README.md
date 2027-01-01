# RozliczTo

Nowoczesna aplikacja PWA do rozliczania rachunków opłacanych dla rodziców. Interfejs jest po polsku, działa na Windows i Androidzie oraz nie wymaga własnego serwera ani instalacji zależności.

## Dlaczego PWA?

PWA jest najprostszy i najbardziej niezawodny w tym przypadku:

- jeden kod działa w Chrome/Edge na Windows i Androidzie,
- można ją zainstalować jak aplikację,
- działa offline dzięki Service Worker i lokalnemu magazynowi IndexedDB/LocalStorage,
- Google Drive można podłączyć bez własnego backendu przez Google Identity Services,
- dane są przechowywane w jednym czytelnym pliku `RozliczTo.json` na Dysku Google.

Alternatywą byłby Flutter, który wymaga większego środowiska i osobnych konfiguracji uwierzytelniania. PWA jest praktyczniejszym rozwiązaniem dla aplikacji opartej głównie na formularzach i synchronizacji pliku.

## Struktura projektu

- `index.html` — układ aplikacji i formularze,
- `styles.css` — responsywny interfejs, motywy jasny i ciemny,
- `app.js` — ekran dashboardu, operacje, zlecenia stałe i synchronizacja,
- `src/core.js` — czyste funkcje obliczeń, filtrów i kwot,
- `src/stats.js` — statystyki: kategoryzacja opisów, sumy miesięczne i roczne, saldo narastające, ranking,
- `src/standing.js` — automatyczne księgowanie zleceń stałych w terminie (przy otwarciu aplikacji, zaległe z datą terminu),
- `src/charts.js` — lekkie wykresy SVG/HTML bez zewnętrznych bibliotek (działają offline),
- `src/drive.js` — integracja z Google Drive przez REST i OAuth,
- `src/localfile.js` — zapis do lokalnego pliku (File System Access API),
- `service-worker.js` — tryb offline i instalacja PWA,
- `manifest.webmanifest` — konfiguracja instalacji,
- `server.js` — lokalny serwer deweloperski,
- `tests/core.test.js`, `tests/stats.test.js` — testy logiki.

Każda operacja i płatność cykliczna może być przypisana do osoby lub projektu. Dashboard pokazuje osobne salda, a filtr w sekcji **Operacje** ogranicza również zestaw danych drukowany lub zapisywany jako PDF. Starsze wpisy bez przypisania są zachowane jako **Nieprzypisane**.

W sekcji **Operacje** można filtrować wpisy po zakresie dat, nazwie osoby lub projektu, opisie, typie oraz minimalnej i maksymalnej kwocie. Własny zakres dat zastępuje wybór okresu miesięcznego lub rocznego.

## Statystyki

Zakładka **Statystyki** zestawia dane z `RozliczTo.json` i reaguje na zmiany na bieżąco:

- filtry **Nazwa** (osoba lub projekt) i **Rok**,
- wskaźniki: suma opłat, suma zwrotów, saldo, średnia miesięczna, najdroższy miesiąc,
- saldo narastająco, opłaty i zwroty miesięcznie,
- wydatki wg kategorii (z udziałem procentowym) oraz kategorie rok do roku (po wybraniu roku: miesiąc po miesiącu),
- sezonowość mediów (prąd, gaz, woda), wydatki wg nieruchomości, zestawienie wg osób i projektów,
- 10 największych opłat.

Kategorie i nieruchomości są przypisywane automatycznie po słowach w opisie (odporne na literówki i polskie znaki). Reguły można zmienić w `CATEGORY_RULES` i `PROPERTY_RULES` w pliku `src/stats.js`; wpisy bez dopasowania trafiają do kategorii „Inne”.

## Uruchomienie na Windows

Wymagane jest Node.js 18 lub nowszy.

```powershell
cd "C:\Users\njablonski\Documents\Python Scripts\RozliczTo"
npm start
```

Otwórz `http://localhost:4173`. Aby uruchomić lokalnie PWA i Google OAuth, przeglądarka musi używać `http://localhost`, a nie nazwy adresu sieciowego.

Testy:

```powershell
npm test
```

## Instalacja na urządzeniach

### Wdrożenie dla HTTPS

PWA oraz Google OAuth na publicznym adresie wymagają HTTPS. Bezpłatna możliwość: GitHub Pages, Cloudflare Pages lub Microsoft Azure Static Web Apps. Przed wdrożeniem ustaw własny adres jako **Authorized JavaScript origin** w Google Cloud.

Podstawowa instalacja na serwerze statycznym polega na przesłaniu zawartości całego katalogu bez `node_modules` i ustawieniu `index.html` jako strony startowej.

Dla **GitHub Pages** repozytorium jest na GitHubie.
Gdy GitHub Pages nie jest jeszcze skonfigurowane. W repozytorium wejdź w Settings → Pages, w sekcji Build and deployment wybierz Deploy from a branch, gałąź master i folder /(root), a potem kliknij Save. Po publikacji strona powinna być dostępna pod adresem: `https://truecapehorn.github.io/RozliczTo/`.

Ważne: dopóki nie skonfigurujesz Google Drive, dane będą zapisane osobno na każdym urządzeniu. Żeby synchronizować je między telefonem a komputerem, trzeba jeszcze skonfigurować **OAut**

### Android

W Chrome otwórz aplikację `https://truecapehorn.github.io/RozliczTo/`, wybierz **Menu > Dodaj do ekranu głównego** albo **Zainstaluj aplikację**.

### Windows

W Microsoft Edge lub Chrome otwórz aplikację, a następnie wybierz ikonę instalacji obok paska adresu lub **Menu > Zainstaluj aplikację**.

## Miejsce przechowywania danych

W **Ustawieniach** wybierasz, gdzie trzymany jest plik `RozliczTo.json`:

- **Tylko to urządzenie** – dane zostają w pamięci przeglądarki, bez synchronizacji.
- **Google Drive** – jak dotychczas (wymaga OAuth Client ID, opis poniżej).
- **Plik lokalny** – plik JSON na telefonie lub komputerze:
  - Chrome/Edge na **Windowsie**: wybierasz istniejący plik lub tworzysz nowy (np. w folderze OneDrive/Dropbox), a aplikacja zapisuje do niego automatycznie, tak jak przy Dysku Google. Po ponownym otwarciu aplikacji dotknij komunikatu o synchronizacji, aby zezwolić na dostęp do pliku (wymóg bezpieczeństwa przeglądarki).
  - **Android** (Chrome nie udostępnia wyboru pliku do automatycznego zapisu): przyciski **Zapisz do pliku** / **Udostępnij plik** oraz **Wczytaj z pliku (scal)**. Wczytany plik jest scalany z danymi w aplikacji, nic nie jest nadpisywane.

Zmiana miejsca przechowywania nie kasuje danych – przy kolejnej synchronizacji dane z nowego magazynu są scalane z lokalnymi.

## Konfiguracja Google Drive i OAuth

1. Wejdź do [Google Cloud Console](https://console.cloud.google.com/) i utwórz projekt.
2. W **APIs & Services > Library** włącz **Google Drive API**.
3. Przejdź do **Google Auth Platform > Branding** i uzupełnij nazwę aplikacji oraz dane użytkownika.
4. Utwórz OAuth 2.0 Client ID:
   - typ aplikacji: **Web application**,
   - dodaj origin: `http://localhost:4173`,
   - dla wdrożenia dodaj origin strony publicznej, np. `https://truecapehorn.github.io`.
5. Skopiuj identyfikator w postaci `xxxx.apps.googleusercontent.com`.
6. W aplikacji otwórz **⚙ Ustawienia**, wklej Client ID i wybierz **Połącz z Google Drive**.
7. Zatwierdź uprawnienie do zarządzania plikami utworzonymi przez tę aplikację.

Aplikacja zapisuje dane w pliku `RozliczTo.json` na Google Drive. Synchronizacja działa przez:

- automatyczne pobranie danych po powrocie do aplikacji lub połączenia z internetem, gdy bieżąca sesja ma ważny token,
- automatyczny zapis po zmianie danych, gdy bieżąca sesja ma ważny token,
- zapisywanie informacji o usuniętych rekordach, aby synchronizacja nie przywracała ich z innego urządzenia,
- ponowne używanie zapisanego ID pliku na Dysku zamiast wybierania go po nazwie przy każdej synchronizacji,
- wyszukanie pliku po nazwie,
- utworzenie pliku, jeśli nie istnieje,
- pobranie danych,
- połączenie rekordów według identyfikatora,
- zapis zaktualizowanej wersji.

Informacja o wcześniejszym połączeniu i ID pliku są zapamiętywane w ustawieniach aplikacji. Google Identity Services nie przechowuje tokenu dostępu po zamknięciu strony, więc po ponownym otwarciu dotknij komunikatu o synchronizacji u góry ekranu, aby odnowić dostęp. To działanie wywołuje logowanie tylko wtedy, gdy jest potrzebny nowy token; zgoda na dostęp nie jest wymuszana ponownie. Google może poprosić o zalogowanie lub zgodę, jeśli sesja konta wygasła albo cofnięto aplikacji uprawnienia.

Do testów startowych nie jest potrzebny API key ani sekretny klucz. Do produkcji nie publikuj żadnego Client Secret w frontendowej aplikacji PWA.
