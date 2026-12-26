// Errores que lanzan nuestras funciones y triggers con un mensaje en español
// pensado para el usuario (cuenta suspendida, ventana de edición, permisos).
const USER_FACING_CODES = ['42501', 'P0001']

// Postgres usa 42501 también para los rechazos de RLS y de permisos por
// columna, y esos mensajes vienen en inglés.
const POSTGRES_PERMISSION_MESSAGE = /^(new row violates|permission denied|must be )/i

export function getDbErrorMessage(error: unknown, fallback: string): string {
  if (!error || typeof error !== 'object') return fallback
  const { code, message } = error as { code?: string; message?: string }

  if (code && message && USER_FACING_CODES.includes(code) && !POSTGRES_PERMISSION_MESSAGE.test(message)) {
    return message
  }
  return fallback
}
