/** Zwraca wartość zmiennej środowiskowej albo rzuca czytelny błąd – bez cichych domyślnych wartości. */
export function requireEnv(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(
      `Brak zmiennej środowiskowej ${name}. Uzupełnij .env.local (wzór: .env.example).`,
    );
  }
  return value;
}
