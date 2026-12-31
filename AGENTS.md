# Instrukcje dla agentów

- Przy każdej zmianie kodu aplikacji zwiększ numer wersji cache w `service-worker.js` (np. `v14` → `v15`). Wersja ta wymusza odświeżenie zasobów PWA po wdrożeniu.
- Utrzymuj ten sam numer wersji w `index.html` (`.app-version`) i stopce wydruku w `styles.css`.
- Po każdej zmianie uruchom `npm test` i napraw ewentualne błędy przed zakończeniem pracy. Testy wersji sprawdzają zgodność numerów w cache, interfejsie i wydruku.
