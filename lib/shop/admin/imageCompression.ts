/*
  lib/shop/admin/imageCompression.ts

  Compression des images produit dans le navigateur, AVANT l'envoi vers
  Supabase Storage :
    - redimensionnement (côté le plus long ≤ 1600 px par défaut) ;
    - encodage WebP (qualité 0.82) ;
    - repli JPEG si le navigateur ne sait pas encoder le WebP.

  AVIF n'est pas utilisé : aucun navigateur majeur ne l'encode via <canvas>
  de façon fiable. Le bucket accepte néanmoins les fichiers AVIF.

  Utilisation : Client Components uniquement (dépend du DOM).
*/

export interface CompressedImage {
  blob:      Blob
  width:     number
  height:    number
  mimeType:  'image/webp' | 'image/jpeg'
  extension: 'webp' | 'jpg'
}

export const ACCEPTED_IMAGE_INPUT = 'image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,image/gif'

const MAX_INPUT_BYTES = 30 * 1024 * 1024

interface Decoded {
  source: CanvasImageSource
  width:  number
  height: number
  close:  () => void
}

async function decode(file: File): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      /* repli sur <img> ci-dessous */
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) }
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('Format d’image non pris en charge par ce navigateur (essayez JPEG, PNG ou WebP).')
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(resolve, type, quality))
}

export async function compressImageForUpload(
  file: File,
  { maxDimension = 1600, quality = 0.82 }: { maxDimension?: number; quality?: number } = {},
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) throw new Error('Ce fichier n’est pas une image.')
  if (file.size > MAX_INPUT_BYTES)     throw new Error('Image source trop lourde (30 Mo max).')

  const decoded = await decode(file)
  try {
    if (!decoded.width || !decoded.height) throw new Error('Dimensions d’image invalides.')

    const scale  = Math.min(1, maxDimension / Math.max(decoded.width, decoded.height))
    const width  = Math.max(1, Math.round(decoded.width * scale))
    const height = Math.max(1, Math.round(decoded.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width  = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Compression impossible dans ce navigateur.')

    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(decoded.source, 0, 0, width, height)

    const webp = await canvasToBlob(canvas, 'image/webp', quality)
    if (webp && webp.type === 'image/webp') {
      return { blob: webp, width, height, mimeType: 'image/webp', extension: 'webp' }
    }

    // Repli JPEG : fond blanc sous les zones transparentes
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.85)
    if (!jpeg) throw new Error('Compression impossible dans ce navigateur.')
    return { blob: jpeg, width, height, mimeType: 'image/jpeg', extension: 'jpg' }
  } finally {
    decoded.close()
  }
}
