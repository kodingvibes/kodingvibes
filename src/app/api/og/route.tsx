import { ImageResponse } from 'next/og';
import { NextRequest } from 'next/server';
import type { ReactElement } from 'react';
import { toGitHubRawUrl } from '@/lib/github';
import { getMarkdownImageUrls } from '@/lib/markdown-images';

export const runtime = 'nodejs';

const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

const UUID_REGEX = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 5000;
const MAX_IMAGE_REDIRECTS = 3;

/**
 * Sanitiza texto para evitar que caracteres Unicode problemáticos causen errores
 * en la carga dinámica de fuentes de Satori/ImageResponse. Elimina todos los
 * diacríticos, símbolos, emojis y caracteres especiales, dejando solo ASCII básico
 * (a-z, A-Z, 0-9, espacios y puntuación básica).
 */
function sanitizeText(text: string): string {
  if (!text) return '';

  return text
    // Reemplazar flechas comunes con equivalentes ASCII
    .replace(/→|➔|➜|➡|⇒|⟹/g, '>>')
    .replace(/←|⬅|⟸|⇐/g, '<<')
    .replace(/↑|⬆/g, '^')
    .replace(/↓|⬇/g, 'v')
    // Reemplazar comillas tipográficas con comillas ASCII
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    // Reemplazar guiones especiales
    .replace(/—|–/g, '-')
    // Reemplazar puntos suspensivos
    .replace(/…/g, '...')
    // Normalizar y remover todos los diacríticos (á->a, é->e, ñ->n, etc.)
    // NFD descompone caracteres acentuados en base + diacrítico
    .normalize('NFD')
    // Eliminar todos los diacríticos (combining marks)
    .replace(/[\u0300-\u036f]/g, '')
    // Eliminar cualquier carácter no-ASCII que quede
    .replace(/[^\x00-\x7F]/g, '')
    // Limpiar espacios múltiples
    .replace(/\s+/g, ' ')
    .trim();
}

/** Convierte un color hex (#RRGGBB) a rgba(). Retorna indigo como fallback si el formato no es válido. */
function hexToRgba(hex: string, alpha: number): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return `rgba(99,102,241,${alpha})`;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/** Las URLs las escriben usuarios y bots: solo se descarga de hosts conocidos. */
function isAllowedImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return false;
    if (url.hostname === 'img.youtube.com' || url.hostname === 'i.ytimg.com') return true;
    if (url.hostname === 'github.com') {
      return /^\/(?:user-attachments\/assets\/|[^/]+\/[^/]+\/raw\/)/.test(url.pathname);
    }
    if (url.hostname.endsWith('.githubusercontent.com')) return true;
    if (url.hostname === 'github-production-user-asset-6210df.s3.amazonaws.com') return true;
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    return Boolean(supabaseUrl) &&
      url.origin === new URL(supabaseUrl!).origin &&
      url.pathname.startsWith('/storage/v1/object/public/');
  } catch {
    return false;
  }
}

async function readLimited(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (!response.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(chunks);
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
}

/** Sigue las redirecciones a mano para validar cada salto: GitHub redirige sus imágenes. */
async function fetchAllowedImage(imageUrl: string): Promise<Response | null> {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  let url = imageUrl;
  for (let hop = 0; hop <= MAX_IMAGE_REDIRECTS; hop++) {
    if (!isAllowedImageUrl(url)) return null;
    const response = await fetch(url, { redirect: 'manual', signal });
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) return response;
    await response.body?.cancel();
    url = new URL(location, url).toString();
  }
  return null;
}

/** Descarga la imagen del post como data URL. Devuelve null si no se puede usar. */
async function loadImageData(imageUrl: string): Promise<string | null> {
  try {
    const response = await fetchAllowedImage(imageUrl);
    if (!response?.ok) return null;

    const contentType = (response.headers.get('content-type') || '').split(';')[0].trim();
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(contentType)) return null;

    const buffer = await readLimited(response, IMAGE_MAX_BYTES);
    if (!buffer) return null;

    try {
      // Satori no sabe leer WebP, así que se convierte todo a JPEG.
      const { default: sharp } = await import('sharp');
      const jpeg = await sharp(buffer, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize(OG_WIDTH, OG_HEIGHT, { fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#0a0a0e' })
        .jpeg()
        .toBuffer();
      return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
    } catch (error) {
      console.error('Error converting OG image:', error);
      if (contentType === 'image/webp') return null;
      return `data:${contentType};base64,${buffer.toString('base64')}`;
    }
  } catch {
    return null;
  }
}

async function createPngResponse(image: ReactElement) {
  const rendered = new ImageResponse(image, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
  });

  const pngBuffer = await rendered.arrayBuffer();

  return new Response(pngBuffer, {
    headers: {
      'Content-Type': 'image/png',
      'Content-Length': String(pngBuffer.byteLength),
      'Cache-Control': 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
    },
  });
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    // Todo sale del post: aceptar título o imagen por parámetro permitiría
    // generar tarjetas ajenas con nuestra marca y descargar URLs arbitrarias.
    const postId = searchParams.get('id');
    let title = 'KodingVibes';
    let imageUrl: string | null = null;
    let groupName: string | null = null;
    let groupColor: string | null = null;

    // If we have a post ID, try to fetch the post data from Supabase
    if (postId && UUID_REGEX.test(postId)) {
      try {
        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

        if (supabaseUrl && supabaseKey) {
          const headers = {
            'apikey': supabaseKey,
            'Authorization': `Bearer ${supabaseKey}`,
          };

          const response = await fetch(`${supabaseUrl}/rest/v1/posts?id=eq.${postId}&select=title,content,image_url,group_id&is_deleted=eq.false&status=eq.published`, {
            headers,
            signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          });

          if (response.ok) {
            const data = await response.json();
            if (data && data.length > 0) {
              title = sanitizeText(data[0].title || '') || title;
              // Sin imagen propia, sirve la primera del texto que se pueda descargar.
              imageUrl = data[0].image_url ||
                getMarkdownImageUrls(data[0].content || '').map(toGitHubRawUrl).find(isAllowedImageUrl) ||
                null;
              // Fetch group name and color if the post belongs to a group
              if (data[0].group_id) {
                const groupResponse = await fetch(`${supabaseUrl}/rest/v1/groups?id=eq.${data[0].group_id}&select=name,color`, {
                  headers,
                  signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
                });
                if (groupResponse.ok) {
                  const groupData = await groupResponse.json();
                  if (groupData && groupData.length > 0) {
                    groupName = sanitizeText(groupData[0].name);
                    groupColor = groupData[0].color;
                  }
                }
              }
            }
          }
        }
      } catch (fetchError) {
        // Log error without sensitive details
        if (process.env.NODE_ENV === 'development') {
          console.error('Error fetching post data:', fetchError);
        }
        // Continue with default values
      }
    }

    const postImage = imageUrl ? await loadImageData(imageUrl) : null;

    // Validate groupColor is usable before passing to the renderer
    const safeGroupColor = (groupColor && /^#[0-9a-fA-F]{6}$/.test(groupColor)) ? groupColor : null;

    // Generate the image
    const renderCard = (imageData: string | null) => (
      <div
        style={{
          height: '100%',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#0a0a0e',
          position: 'relative',
        }}
      >
        {imageData ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageData}
              alt=""
              style={{
                position: 'absolute',
                top: '0',
                left: '0',
                width: '100%',
                height: '100%',
                objectFit: 'cover',
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: '0',
                background: 'rgba(6,8,16,0.42)',
              }}
            />
            <div
              style={{
                position: 'absolute',
                inset: '0',
                background: 'linear-gradient(135deg, rgba(10,10,14,0.44) 0%, rgba(10,10,14,0.28) 55%, rgba(10,10,14,0.52) 100%)',
              }}
            />
          </>
        ) : null}

        {/* ─── BACKGROUND DEPTH LAYER ─── */}
        {/* Orb indigo – esquina superior izquierda */}
        <div
          style={{
            position: 'absolute',
            top: '-150px',
            left: '-110px',
            width: '460px',
            height: '460px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(99,102,241,0.3) 0%, transparent 62%)',
          }}
        />
        {/* Orb violeta – esquina inferior derecha */}
        <div
          style={{
            position: 'absolute',
            bottom: '-140px',
            right: '-100px',
            width: '420px',
            height: '420px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(168,85,247,0.22) 0%, transparent 62%)',
          }}
        />
        {/* Orb rosa – zona central derecha (sutil) */}
        <div
          style={{
            position: 'absolute',
            top: '200px',
            right: '40px',
            width: '260px',
            height: '260px',
            borderRadius: '50%',
            background: 'radial-gradient(circle, rgba(233,69,96,0.11) 0%, transparent 60%)',
          }}
        />

        {/* ─── GEOMETRIC RINGS ─── */}
        <div
          style={{
            position: 'absolute',
            top: '-70px',
            right: '-50px',
            width: '260px',
            height: '260px',
            borderRadius: '50%',
            border: '1px solid rgba(99,102,241,0.14)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '-10px',
            right: '30px',
            width: '150px',
            height: '150px',
            borderRadius: '50%',
            border: '1px solid rgba(168,85,247,0.1)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '60px',
            left: '-40px',
            width: '180px',
            height: '180px',
            borderRadius: '50%',
            border: '1px solid rgba(168,85,247,0.08)',
          }}
        />

        {/* ─── DECORATIVE PARTICLES ─── */}
        <div
          style={{
            position: 'absolute',
            top: '108px',
            left: '200px',
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            backgroundColor: 'rgba(99,102,241,0.45)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '175px',
            left: '250px',
            width: '4px',
            height: '4px',
            borderRadius: '50%',
            backgroundColor: 'rgba(168,85,247,0.35)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '155px',
            right: '220px',
            width: '5px',
            height: '5px',
            borderRadius: '50%',
            backgroundColor: 'rgba(233,69,96,0.4)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '110px',
            left: '130px',
            width: '4px',
            height: '4px',
            borderRadius: '50%',
            backgroundColor: 'rgba(99,102,241,0.3)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '300px',
            left: '90px',
            width: '3px',
            height: '3px',
            borderRadius: '50%',
            backgroundColor: 'rgba(168,85,247,0.25)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            top: '90px',
            right: '260px',
            width: '3px',
            height: '3px',
            borderRadius: '50%',
            backgroundColor: 'rgba(99,102,241,0.3)',
          }}
        />

        {/* ─── DIAGONAL ACCENT LINES ─── */}
        <div
          style={{
            position: 'absolute',
            top: '55px',
            right: '195px',
            width: '130px',
            height: '1px',
            background: 'linear-gradient(90deg, transparent, rgba(99,102,241,0.25), transparent)',
          }}
        />
        <div
          style={{
            position: 'absolute',
            bottom: '90px',
            left: '60px',
            width: '90px',
            height: '1px',
            background: 'linear-gradient(90deg, transparent, rgba(168,85,247,0.2), transparent)',
          }}
        />

        {/* ─── HEADER BAR ─── */}
        <div
          style={{
            position: 'absolute',
            top: '0',
            left: '0',
            right: '0',
            height: '78px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 56px',
            borderBottom: '1px solid rgba(255,255,255,0.07)',
          }}
        >
          {/* Logo group */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <svg width="36" height="36" viewBox="0 0 40 40" fill="none">
              <circle cx="20" cy="20" r="18" stroke="#6366f1" strokeWidth="2" fill="none" />
              <path d="M14 14L10 20L14 26" stroke="#a855f7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <path d="M26 14L30 20L26 26" stroke="#a855f7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <path d="M18 28L22 12" stroke="#6366f1" strokeWidth="2" strokeLinecap="round" fill="none" />
            </svg>
            <span style={{ fontSize: '21px', fontWeight: 'bold', color: '#fff', letterSpacing: '-0.01em' }}>
              Koding<span style={{ color: '#a855f7' }}>Vibes</span>
            </span>
          </div>

          {/* URL badge con indicador online */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '9px',
              background: 'rgba(99,102,241,0.1)',
              border: '1px solid rgba(99,102,241,0.22)',
              borderRadius: '24px',
              padding: '7px 18px',
            }}
          >
            <div
              style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#22c55e',
              }}
            />
            <span style={{ color: '#a5b4fc', fontSize: '14px', fontWeight: '600' }}>
              kodingvibes.com
            </span>
          </div>
        </div>

        {/* ─── MAIN CONTENT ─── */}
        {imageData ? (
          /* Layout split: imagen izquierda, texto derecha */
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'row',
              alignItems: 'center',
              padding: '0 56px',
              gap: '52px',
            }}
          >
            {/* Imagen del post */}
            <div
              style={{
                width: '440px',
                height: '340px',
                flexShrink: 0,
                display: 'flex',
                borderRadius: '20px',
                position: 'relative',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageData}
                style={{
                  width: '440px',
                  height: '340px',
                }}
                alt=""
              />
              {/* Gradiente inferior para blend con fondo oscuro */}
              <div
                style={{
                  position: 'absolute',
                  bottom: '0',
                  left: '0',
                  right: '0',
                  height: '153px',
                  background: 'linear-gradient(180deg, transparent, rgba(10,10,14,0.55))',
                }}
              />
            </div>

            {/* Contenido textual */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                justifyContent: 'center',
              }}
            >
              {/* Pill tag – nombre del canal/grupo */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  background: safeGroupColor ? hexToRgba(safeGroupColor, 0.1) : 'rgba(99,102,241,0.08)',
                  border: `1px solid ${safeGroupColor ? hexToRgba(safeGroupColor, 0.25) : 'rgba(99,102,241,0.2)'}`,
                  borderRadius: '30px',
                  padding: '8px 22px',
                  marginBottom: '24px',
                }}
              >
                <div
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: safeGroupColor || '#6366f1',
                  }}
                />
                <span
                  style={{
                    color: safeGroupColor || '#a5b4fc',
                    fontSize: '14px',
                    fontWeight: '700',
                    letterSpacing: '0.12em',
                  }}
                >
                  {(groupName || 'KodingVibes').toUpperCase()}
                </span>
              </div>

              {/* Título */}
              <div
                style={{
                  fontSize: '46px',
                  fontWeight: '800',
                  color: '#ffffff',
                  textAlign: 'left',
                  lineHeight: '1.2',
                  letterSpacing: '-0.03em',
                }}
              >
                {title.length > 62 ? title.substring(0, 62) + '...' : title}
              </div>

              {/* Línea acento */}
              <div
                style={{
                  marginTop: '28px',
                  width: '80px',
                  height: '3px',
                  background: 'linear-gradient(90deg, #6366f1, #a855f7, transparent)',
                  borderRadius: '2px',
                }}
              />

              {/* CTA persuasivo */}
              <div
                style={{
                  marginTop: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                }}
              >
                <span style={{ color: '#94a3b8', fontSize: '18px', fontWeight: '500' }}>
                  Unete a la conversacion &gt;&gt;
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* Layout centrado: sin imagen */
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 90px',
            }}
          >
            {/* Pill tag – nombre del canal/grupo */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                background: safeGroupColor ? hexToRgba(safeGroupColor, 0.1) : 'rgba(99,102,241,0.08)',
                border: `1px solid ${safeGroupColor ? hexToRgba(safeGroupColor, 0.25) : 'rgba(99,102,241,0.2)'}`,
                borderRadius: '30px',
                padding: '8px 22px',
                marginBottom: '30px',
              }}
            >
              <div
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: safeGroupColor || '#6366f1',
                }}
              />
              <span
                style={{
                  color: safeGroupColor || '#a5b4fc',
                  fontSize: '14px',
                  fontWeight: '700',
                  letterSpacing: '0.12em',
                }}
              >
                {(groupName || 'KodingVibes').toUpperCase()}
              </span>
            </div>

            {/* Título principal */}
            <div
              style={{
                fontSize: '56px',
                fontWeight: '800',
                color: '#ffffff',
                textAlign: 'center',
                lineHeight: '1.18',
                letterSpacing: '-0.03em',
                maxWidth: '940px',
              }}
            >
              {title.length > 72 ? title.substring(0, 72) + '...' : title}
            </div>

            {/* Línea acento */}
            <div
              style={{
                marginTop: '38px',
                width: '100px',
                height: '3px',
                background: 'linear-gradient(90deg, transparent, #6366f1, #a855f7, transparent)',
                borderRadius: '2px',
              }}
            />

            {/* CTA persuasivo */}
            <div
              style={{
                marginTop: '30px',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
              }}
            >
              <span style={{ color: '#94a3b8', fontSize: '18px', fontWeight: '500' }}>
                Unete a la conversacion &gt;&gt;
              </span>
            </div>
          </div>
        )}

        {/* ─── BOTTOM ACCENT BAR ─── */}
        <div
          style={{
            position: 'absolute',
            bottom: '0',
            left: '0',
            right: '0',
            height: '5px',
            background: 'linear-gradient(90deg, #6366f1 0%, #a855f7 30%, #e94560 60%, #a855f7 85%, #6366f1 100%)',
          }}
        />
      </div>
    );

    if (postImage) {
      try {
        return await createPngResponse(renderCard(postImage));
      } catch (e) {
        console.error('Error rendering OG image with post image:', e);
      }
    }
    return await createPngResponse(renderCard(null));
  } catch (e) {
    console.error('Error generating OG image:', e);
    try {
      return await createPngResponse(
        <div style={{ width: 1200, height: 630, backgroundColor: '#0a0a0e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ color: '#ffffff', fontSize: '48px', fontWeight: 'bold', fontFamily: 'sans-serif' }}>KodingVibes</span>
        </div>,
      );
    } catch {
      return new Response(null, { status: 500 });
    }
  }
}
