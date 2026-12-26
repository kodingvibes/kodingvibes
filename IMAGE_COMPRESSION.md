# Compresión de Imágenes en KodingVibes

Este documento explica cómo funciona el sistema de compresión de imágenes implementado en el proyecto.

## 🎯 Objetivo

Reducir el espacio utilizado en el bucket de Supabase Storage mediante:
1. Compresión automática de imágenes al subirlas (lado del cliente)
2. Script para comprimir imágenes existentes (lado del servidor)

## 📦 Compresión Automática (Nuevas Imágenes)

### Cómo Funciona

Todas las imágenes nuevas que se suben a través de:
- Crear un nuevo post
- Editar un post existente
- Pegar imágenes desde el portapapeles

Son automáticamente comprimidas **antes** de subirlas al bucket usando la librería `browser-image-compression`.

### Configuración de Compresión

La función `compressImage` en `src/lib/utils.ts` aplica las siguientes configuraciones:

- **Tamaño máximo**: 1 MB
- **Dimensiones máximas**: 1280px (ancho o alto)
- **Formato**: WebP (mejor compresión con calidad)
- **Web Worker**: desactivado, porque la librería carga su worker desde un CDN que la CSP bloquea
- **GIF**: se suben sin comprimir para conservar la animación

### Ajustar la Compresión

Para modificar los parámetros de compresión, edita `src/lib/utils.ts`:

```typescript
const defaultOptions = {
  maxSizeMB: 1,           // Cambiar tamaño máximo en MB
  maxWidthOrHeight: 1280, // Cambiar dimensiones máximas
  useWebWorker: false,
  fileType: 'image/webp', // Cambiar formato de salida
};
```

## 🔄 Comprimir Imágenes Existentes

### Script de Compresión Masiva

El script `scripts/compress-existing-images.js` permite comprimir todas las imágenes ya existentes en el bucket.

### Requisitos Previos

1. Asegúrate de tener un archivo `.env.local` con:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=tu_url_de_supabase
   SUPABASE_SERVICE_ROLE_KEY=tu_service_role_key
   ```

2. El Service Role Key se encuentra en:
   - Dashboard de Supabase → Settings → API → Service Role Key
   - ⚠️ **Nunca** expongas esta clave en código del cliente

### Ejecutar el Script

```bash
npm run images:compress
```

### ¿Qué Hace el Script?

1. **Lista** todas las imágenes del bucket `images`
2. **Descarga** cada imagen
3. **Comprime** usando sharp:
   - Redimensiona a máximo 1280px de ancho
   - Ajusta calidad al 75%
   - Convierte a WebP (los GIF se omiten; las imágenes con transparencia quedan en PNG)
4. **Sube** el resultado solo si el ahorro es de al menos el 5%. Si el nombre no cambia, reemplaza el archivo; si cambia (`foto.jpg` pasa a `foto.webp`), sube uno nuevo y nunca pisa otra imagen que ya tenga ese nombre
5. **Anota** cada cambio de nombre en `rename-map.json` después de cada archivo, conservando lo de ejecuciones anteriores
6. **Reporta** estadísticas de ahorro

Un archivo dañado se cuenta como fallido y el script sigue con el siguiente.

### Actualizar la base de datos y borrar los originales

El script **no borra** los originales que cambian de nombre, porque la base de datos
sigue apuntando a ellos. El orden es:

1. `npm run images:compress`
2. `npm run images:rewrite -- --dry-run`, y después `npm run images:rewrite`
3. Revisar que nada use la URL antigua antes de borrar un original a mano. El paso 2
   actualiza `posts.image_url`, los avatares y los banners, pero **no** las imágenes
   incrustadas en el Markdown de `posts.content` y `comments.content`

Hasta borrar los originales, el bucket ocupa más espacio y no menos.

### Configuración del Script

Edita `scripts/compress-existing-images.js`:

```javascript
const MAX_WIDTH = 1280;    // Ancho máximo en píxeles
const QUALITY = 75;        // Calidad de compresión (0-100)
const BUCKET_NAME = 'images'; // Nombre del bucket
```

## 🔒 Seguridad

### Validación de Archivos

Antes de comprimir, todas las imágenes pasan por validación en `src/lib/security/validation.ts`:

- **Tipos permitidos**: JPEG, PNG, GIF, WebP
- **Tamaño máximo original**: 5 MB
- **Tamaño máximo comprimido**: 2 MB (en upload)

### Service Role Key

- ⚠️ El script de compresión masiva usa el Service Role Key
- Solo ejecuta este script en tu máquina local o servidor seguro
- **Nunca** incluyas el Service Role Key en código del cliente
- **Nunca** lo commits a Git (debe estar en `.env.local` que está en `.gitignore`)

## 🎨 Formatos Soportados

### Compresión del Cliente (browser-image-compression)
- ✅ JPEG → WebP
- ✅ PNG → WebP
- ⚠️ GIF → Se sube sin cambios
- ✅ WebP → WebP optimizado

### Compresión del Servidor (sharp)
- ✅ JPEG → WebP
- ✅ PNG con transparencia → PNG optimizado
- ✅ PNG sin transparencia → WebP
- ✅ WebP → WebP optimizado
- ⚠️ GIF animado → Se mantiene sin cambios (sharp no soporta GIFs animados)

## 📊 Beneficios

### Reducción de Costos
- Menor uso de storage en Supabase
- Menor uso de ancho de banda
- Tiempos de carga más rápidos

### Mejor Experiencia de Usuario
- Carga más rápida de imágenes
- Menor consumo de datos móviles
- Mejor rendimiento en redes lentas

## 🛠️ Solución de Problemas

### Error: "Sharp no está instalado"
```bash
npm install sharp --save-dev
```

### Error: "dotenv no está instalado"
```bash
npm install dotenv --save-dev
```

### Error: "Missing Supabase environment variables"
Verifica que `.env.local` contenga:
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

### Error al procesar imágenes
- Verifica que el bucket `images` exista
- Verifica que el Service Role Key tenga permisos de lectura/escritura
- Revisa los logs de Supabase Dashboard → Storage → Logs

## 📝 Notas Adicionales

- Las imágenes se comprimen **antes** de subirlas, no después
- El script puede tardar dependiendo del número de imágenes
- Se recomienda hacer un backup antes de ejecutar el script de compresión masiva
- El script incluye una pausa de 150ms entre cada imagen para no sobrecargar la API

## 🔗 Referencias

- [browser-image-compression](https://www.npmjs.com/package/browser-image-compression)
- [sharp](https://sharp.pixelplumbing.com/)
- [Supabase Storage](https://supabase.com/docs/guides/storage)
