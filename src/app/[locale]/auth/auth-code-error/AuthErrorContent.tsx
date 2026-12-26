'use client'

import { Link } from '@/i18n/navigation'
import { useEffect, useState } from 'react'
import { AlertCircle } from 'lucide-react'

export default function AuthErrorContent() {
  // Client-only read of ?error= so this route keeps server rendering instead of
  // bailing out to an empty document for clients without JS.
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setError(new URLSearchParams(window.location.search).get('error'))
  }, [])

  const getErrorMessage = (errorCode: string | null) => {
    switch (errorCode) {
      case 'no-code':
        return 'No se recibió el código de autorización de Google.'
      case 'unexpected':
        return 'Ocurrió un error inesperado durante la autenticación.'
      default:
        return errorCode || 'Ocurrió un error durante la autenticación.'
    }
  }

  return (
    <main className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-card border border-border rounded-xl p-8 text-center">
        <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="h-8 w-8 text-destructive" />
        </div>
        
        <h1 className="text-2xl font-bold text-foreground mb-2">
          No se pudo iniciar sesión
        </h1>
        
        <p className="text-muted-foreground mb-6">
          {getErrorMessage(error)}
        </p>
        
        <div className="space-y-3">
          <Link
            href="/"
            className="btn btn-primary"
          >
            Volver al inicio e intentarlo de nuevo
          </Link>
        </div>
      </div>
    </main>
  )
}
