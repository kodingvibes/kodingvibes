// OWASP Input Validation & Sanitization Utilities

// Validación de strings. No altera el texto más allá de recortar espacios: el
// contenido se guarda tal cual y react-markdown escapa el HTML al mostrarlo.
export function validateString(input: string, options: {
  maxLength?: number
  minLength?: number
} = {}): { valid: boolean; error?: string; sanitized?: string } {
  const { maxLength = 1000, minLength = 1 } = options
  
  if (!input || typeof input !== 'string') {
    return { valid: false, error: 'El texto es obligatorio' }
  }
  
  const trimmed = input.trim()
  
  if (trimmed.length < minLength) {
    return { valid: false, error: `Debe tener al menos ${minLength} caracteres` }
  }
  
  if (trimmed.length > maxLength) {
    return { valid: false, error: `No puede superar los ${maxLength} caracteres` }
  }
  
  return { valid: true, sanitized: trimmed }
}

// Validación de URLs
export function validateURL(input: string): { valid: boolean; error?: string; sanitized?: string } {
  if (!input) {
    return { valid: false, error: 'La URL es obligatoria' }
  }
  
  try {
    const url = new URL(input)
    
    // Solo permitir protocolos seguros
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return { valid: false, error: 'Solo se permiten enlaces http o https' }
    }
    
    // Bloquear URLs con credenciales
    if (url.username || url.password) {
      return { valid: false, error: 'No se permiten enlaces con usuario o contraseña' }
    }
    
    return { valid: true, sanitized: url.toString() }
  } catch {
    return { valid: false, error: 'El enlace no es válido' }
  }
}

// Validación de IDs (UUID)
export function validateUUID(input: string): { valid: boolean; error?: string } {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  
  if (!uuidRegex.test(input)) {
    return { valid: false, error: 'Invalid UUID format' }
  }
  
  return { valid: true }
}

// Los GIF se suben sin comprimir para conservar la animación
const MAX_GIF_SIZE_MB = 5

// Validación de archivos
export function validateFile(file: File, options: {
  maxSizeMB?: number
  allowedTypes?: string[]
} = {}): { valid: boolean; error?: string } {
  const { maxSizeMB = 5, allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] } = options
  
  if (!file) {
    return { valid: false, error: 'Selecciona un archivo' }
  }
  
  if (file.size > maxSizeMB * 1024 * 1024) {
    return { valid: false, error: `El archivo no puede superar los ${maxSizeMB}MB` }
  }
  
  if (file.type === 'image/gif' && file.size > MAX_GIF_SIZE_MB * 1024 * 1024) {
    return { valid: false, error: `Los GIF no pueden superar los ${MAX_GIF_SIZE_MB}MB` }
  }

  if (!allowedTypes.includes(file.type)) {
    return { valid: false, error: 'Formato no permitido. Usa PNG, JPG, GIF o WebP' }
  }
  
  return { valid: true }
}

// Validación de rate limiting por usuario
const userActionMap = new Map<string, { count: number; resetTime: number }>()

export function checkUserRateLimit(userId: string, action: string, maxRequests: number = 10, windowMs: number = 60000): boolean {
  const key = `${userId}:${action}`
  const now = Date.now()
  const record = userActionMap.get(key)
  
  if (!record || now > record.resetTime) {
    userActionMap.set(key, { count: 1, resetTime: now + windowMs })
    return true
  }
  
  if (record.count >= maxRequests) {
    return false
  }
  
  record.count++
  return true
}

// Validación de inputs de búsqueda
export function validateSearchInput(input: string): { valid: boolean; error?: string; sanitized?: string } {
  if (!input || typeof input !== 'string') {
    return { valid: false, error: 'Search query is required' }
  }
  
  const trimmed = input.trim()
  
  if (trimmed.length < 2) {
    return { valid: false, error: 'Search query must be at least 2 characters' }
  }
  
  if (trimmed.length > 100) {
    return { valid: false, error: 'Search query must not exceed 100 characters' }
  }
  
  // Remover caracteres especiales de búsqueda peligrosos
  const sanitized = trimmed.replace(/[<>\"']/g, '')
  
  return { valid: true, sanitized }
}

// Validación de Email
export function validateEmail(email: string): { valid: boolean; error?: string } {
  if (!email || typeof email !== 'string') {
    return { valid: false, error: 'Email is required' }
  }
  
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  
  if (!emailRegex.test(email)) {
    return { valid: false, error: 'Invalid email format' }
  }
  
  return { valid: true }
}
