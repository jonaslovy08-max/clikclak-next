'use client'
/*
  components/admin/shop/ProductImagesManager.tsx

  Gestion des images d'un produit Boutique :
    1. compression dans le navigateur (WebP, 1600 px max) ;
    2. envoi direct vers Supabase Storage avec la session de l'admin
       (client navigateur = clé publishable + RLS Storage, jamais service_role) ;
    3. enregistrement en base via Server Action (vérifie rôle + chemin + fichier).
  Réordonnancement (la première image est l'image principale), texte
  alternatif, suppression.
*/

import { useRouter } from 'next/navigation'
import { useRef, useState, type DragEvent } from 'react'
import { ACCEPTED_IMAGE_INPUT, compressImageForUpload } from '@/lib/shop/admin/imageCompression'
import {
  LIMITS,
  SHOP_IMAGES_BUCKET,
  SHOP_MAX_IMAGES_PER_PRODUCT,
  SHOP_MAX_IMAGE_BYTES,
} from '@/lib/shop/admin/shared'
import type { ShopProductImage } from '@/lib/shop/admin/types'
import {
  deleteShopProductImageAction,
  registerShopProductImageAction,
  reorderShopProductImagesAction,
  updateShopProductImageAltAction,
} from '@/app/(fr)/admin/(dashboard)/boutique/produits/actions'
import { btnSecondaryClass, shopCardClass } from './ui'

interface Props {
  productId:   string
  productName: string
  images:      ShopProductImage[]
  readOnly:    boolean
}

type UploadStatus = 'compressing' | 'uploading' | 'saving' | 'done' | 'error'

interface UploadItem {
  key:          string
  name:         string
  status:       UploadStatus
  originalSize: number
  finalSize?:   number
  message?:     string
}

const STATUS_LABEL: Record<UploadStatus, string> = {
  compressing: 'Compression…',
  uploading:   'Envoi…',
  saving:      'Enregistrement…',
  done:        'Ajoutée',
  error:       'Échec',
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`
  return `${(n / (1024 * 1024)).toFixed(1)} Mo`
}

/* ── Texte alternatif (enregistré à la sortie du champ) ─── */

function AltInput({ image, index, disabled }: { image: ShopProductImage; index: number; disabled: boolean }) {
  const [value, setValue]   = useState(image.alt ?? '')
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  async function save() {
    if (value.trim() === (image.alt ?? '')) return
    setStatus('saving')
    const res = await updateShopProductImageAltAction({ image_id: image.id, alt: value })
    setStatus(res.success ? 'saved' : 'error')
  }

  return (
    <div>
      <input
        type="text"
        value={value}
        onChange={e => { setValue(e.target.value); setStatus('idle') }}
        onBlur={save}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
        }}
        disabled={disabled}
        maxLength={LIMITS.imageAlt}
        placeholder="Texte alternatif"
        aria-label={`Texte alternatif de l’image ${index + 1}`}
        className="w-full h-8 px-2 rounded-btn bg-white/5 border border-white/10 text-xs font-rubik text-foreground placeholder:text-foreground/25 focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:opacity-60"
      />
      {status !== 'idle' && (
        <p className={`mt-0.5 text-[10px] font-rubik ${status === 'error' ? 'text-red-400' : 'text-foreground/35'}`}>
          {status === 'saving' ? 'Enregistrement…' : status === 'saved' ? 'Enregistré' : 'Échec de l’enregistrement'}
        </p>
      )}
    </div>
  )
}

/* ── Composant principal ─────────────────────────────────── */

export function ProductImagesManager({ productId, productName, images, readOnly }: Props) {
  const router   = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)

  const [uploads, setUploads]             = useState<UploadItem[]>([])
  const [uploading, setUploading]         = useState(false)
  const [busyImageId, setBusyImageId]     = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [error, setError]                 = useState<string | null>(null)
  const [dragOver, setDragOver]           = useState(false)

  const remaining = SHOP_MAX_IMAGES_PER_PRODUCT - images.length

  async function handleFiles(list: FileList | File[]) {
    setError(null)
    let files = Array.from(list).filter(f => f.type.startsWith('image/'))
    if (files.length === 0) return
    if (remaining <= 0) {
      setError(`Limite de ${SHOP_MAX_IMAGES_PER_PRODUCT} images atteinte pour ce produit.`)
      return
    }
    if (files.length > remaining) {
      setError(`Seules les ${remaining} premières images ont été retenues (maximum ${SHOP_MAX_IMAGES_PER_PRODUCT}).`)
      files = files.slice(0, remaining)
    }

    // Chargé à la demande : le client Supabase navigateur n'alourdit pas la fiche produit
    const { createSupabaseBrowserClient } = await import('@/lib/supabase/client')
    const supabase = createSupabaseBrowserClient()
    const items: UploadItem[] = files.map(f => ({
      key: crypto.randomUUID(), name: f.name, status: 'compressing', originalSize: f.size,
    }))
    setUploads(items)
    setUploading(true)

    for (const [i, file] of files.entries()) {
      const key   = items[i].key
      const patch = (p: Partial<UploadItem>) =>
        setUploads(prev => prev.map(u => (u.key === key ? { ...u, ...p } : u)))

      try {
        const compressed = await compressImageForUpload(file)
        if (compressed.blob.size > SHOP_MAX_IMAGE_BYTES) {
          throw new Error('Image trop lourde après compression (5 Mo max).')
        }
        patch({ status: 'uploading', finalSize: compressed.blob.size })

        const path = `products/${productId}/${crypto.randomUUID()}.${compressed.extension}`
        const { error: uploadError } = await supabase.storage
          .from(SHOP_IMAGES_BUCKET)
          .upload(path, compressed.blob, {
            contentType:  compressed.mimeType,
            cacheControl: '31536000',
            upsert:       false,
          })
        if (uploadError) throw new Error(`Envoi refusé : ${uploadError.message}`)

        patch({ status: 'saving' })
        const res = await registerShopProductImageAction({
          product_id:   productId,
          storage_path: path,
          width:        compressed.width,
          height:       compressed.height,
          size_bytes:   compressed.blob.size,
          mime_type:    compressed.mimeType,
          alt:          productName.slice(0, LIMITS.imageAlt),
        })
        if (!res.success) {
          await supabase.storage.from(SHOP_IMAGES_BUCKET).remove([path])
          throw new Error(res.message)
        }
        patch({ status: 'done' })
      } catch (e) {
        patch({ status: 'error', message: e instanceof Error ? e.message : 'Erreur inconnue.' })
      }
    }

    setUploading(false)
    if (inputRef.current) inputRef.current.value = ''
    router.refresh()
  }

  async function move(index: number, target: number) {
    if (target < 0 || target >= images.length) return
    const ids = images.map(img => img.id)
    const [moved] = ids.splice(index, 1)
    ids.splice(target, 0, moved)

    setBusyImageId(moved)
    setError(null)
    const res = await reorderShopProductImagesAction({ product_id: productId, image_ids: ids })
    if (!res.success) setError(res.message)
    setBusyImageId(null)
    router.refresh()
  }

  async function remove(imageId: string) {
    setBusyImageId(imageId)
    setError(null)
    const res = await deleteShopProductImageAction(imageId)
    if (!res.success) setError(res.message)
    setBusyImageId(null)
    setConfirmDelete(null)
    router.refresh()
  }

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOver(false)
    if (!readOnly && !uploading) void handleFiles(e.dataTransfer.files)
  }

  const iconBtn = `
    w-8 h-8 flex items-center justify-center rounded-btn
    text-foreground/45 hover:text-foreground hover:bg-white/8
    disabled:opacity-30 disabled:pointer-events-none
    transition-colors duration-220
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60
  `

  return (
    <section className={`${shopCardClass} p-4 sm:p-5`} aria-labelledby="images-heading">
      <header className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h2 id="images-heading" className="text-sm font-rubik font-semibold text-foreground">
            Images <span className="ml-1 text-xs font-normal text-foreground/35 tabular-nums">{images.length}/{SHOP_MAX_IMAGES_PER_PRODUCT}</span>
          </h2>
          <p className="mt-0.5 text-xs font-rubik text-foreground/40">
            La première image est l’image principale. Compression automatique en WebP (1600 px max) avant l’envoi.
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading || remaining <= 0}
            className={btnSecondaryClass}
          >
            <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden>
              <path d="M6.5 2v9M2 6.5h9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
            Ajouter des images
          </button>
        )}
      </header>

      {!readOnly && (
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_IMAGE_INPUT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={e => { if (e.target.files) void handleFiles(e.target.files) }}
        />
      )}

      {error && (
        <p role="alert" className="mb-4 text-sm font-rubik px-4 py-2.5 rounded-btn border text-red-400 bg-red-400/8 border-red-400/20">
          {error}
        </p>
      )}

      {/* Progression des envois */}
      {uploads.length > 0 && (
        <ul className="mb-4 space-y-1.5" aria-live="polite">
          {uploads.map(u => (
            <li key={u.key} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-rubik">
              <span className="text-foreground/60 truncate max-w-[50%]">{u.name}</span>
              <span className={
                u.status === 'error' ? 'text-red-400' : u.status === 'done' ? 'text-green-400' : 'text-foreground/40'
              }>
                {STATUS_LABEL[u.status]}
              </span>
              {u.finalSize !== undefined && (
                <span className="text-foreground/30 tabular-nums">
                  {formatBytes(u.originalSize)} → {formatBytes(u.finalSize)}
                </span>
              )}
              {u.message && <span className="basis-full text-red-400/80">{u.message}</span>}
            </li>
          ))}
        </ul>
      )}

      {images.length === 0 ? (
        <div
          onDragOver={e => { e.preventDefault(); if (!readOnly) setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={[
            'flex flex-col items-center justify-center gap-2 py-10 px-4 rounded-card border border-dashed text-center transition-colors duration-220',
            dragOver ? 'border-accent/60 bg-accent/5' : 'border-white/12',
          ].join(' ')}
        >
          <svg width="28" height="28" viewBox="0 0 16 16" fill="none" aria-hidden className="text-foreground/15">
            <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" stroke="currentColor" strokeWidth="1" />
            <path d="M1.5 11l3.5-3.5 3 3 2-2 4.5 4.5" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
          </svg>
          <p className="text-sm font-rubik text-foreground/35">
            {readOnly ? 'Aucune image.' : 'Glissez des images ici ou utilisez « Ajouter des images ».'}
          </p>
        </div>
      ) : (
        <div
          onDragOver={e => { e.preventDefault(); if (!readOnly) setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={[
            'rounded-card transition-colors duration-220',
            dragOver ? 'ring-2 ring-accent/50 ring-offset-4 ring-offset-background' : '',
          ].join(' ')}
        >
          <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6 gap-3">
            {images.map((img, index) => {
              const busy = busyImageId === img.id
              return (
                <li
                  key={img.id}
                  className={`rounded-card border border-white/8 bg-white/[0.03] overflow-hidden flex flex-col ${busy ? 'opacity-60' : ''}`}
                >
                  <div className="relative aspect-square bg-white/[0.04]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.public_url}
                      alt={img.alt ?? ''}
                      loading="lazy"
                      decoding="async"
                      className="absolute inset-0 w-full h-full object-contain p-2"
                    />
                    {index === 0 && (
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-badge text-[10px] font-rubik font-semibold uppercase tracking-wide bg-accent text-primary-foreground">
                        Principale
                      </span>
                    )}
                  </div>

                  <div className="p-2 space-y-2">
                    <AltInput key={`${img.id}-${img.alt ?? ''}`} image={img} index={index} disabled={readOnly || busy} />

                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10px] font-rubik text-foreground/30 tabular-nums truncate">
                        {img.width && img.height ? `${img.width}×${img.height}` : ''}
                        {img.size_bytes ? ` · ${formatBytes(img.size_bytes)}` : ''}
                      </span>

                      {!readOnly && (
                        confirmDelete === img.id ? (
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => remove(img.id)}
                              disabled={busy}
                              className="h-7 px-2 rounded-btn text-[11px] font-rubik font-semibold text-white bg-red-500 hover:bg-red-500/90 disabled:opacity-50"
                            >
                              Supprimer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(null)}
                              className="h-7 px-2 rounded-btn text-[11px] font-rubik text-foreground/50 hover:text-foreground hover:bg-white/8"
                            >
                              Annuler
                            </button>
                          </span>
                        ) : (
                          <span className="flex items-center">
                            <button
                              type="button"
                              className={iconBtn}
                              onClick={() => move(index, index - 1)}
                              disabled={busy || index === 0}
                              aria-label="Déplacer vers la gauche"
                              title="Déplacer vers la gauche"
                            >
                              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                                <path d="M8.5 3L4.5 7l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              className={iconBtn}
                              onClick={() => move(index, index + 1)}
                              disabled={busy || index === images.length - 1}
                              aria-label="Déplacer vers la droite"
                              title="Déplacer vers la droite"
                            >
                              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                                <path d="M5.5 3l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                            <button
                              type="button"
                              className={`${iconBtn} hover:!text-red-400`}
                              onClick={() => setConfirmDelete(img.id)}
                              disabled={busy}
                              aria-label="Supprimer l’image"
                              title="Supprimer"
                            >
                              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                                <path d="M2.5 4h9M5.5 4V2.5h3V4M4 4l.5 7.5h5L10 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            </button>
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
