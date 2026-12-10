/** Strefa czasowa systemu – wszystkie terminy prezentujemy i liczymy w czasie lokalnym Lublina. */
export const TIME_ZONE = 'Europe/Warsaw';

/** Ile minut rezerwacja PENDING blokuje slot w oczekiwaniu na płatność. */
export const PAYMENT_HOLD_MINUTES = 15;

/** Rezerwacja trwa od 1 do 3 pełnych godzin. */
export const MIN_RESERVATION_HOURS = 1;
export const MAX_RESERVATION_HOURS = 3;

/** Kod dostępu działa od tylu minut przed startem rezerwacji. */
export const CODE_VALID_BEFORE_START_MINUTES = 10;
