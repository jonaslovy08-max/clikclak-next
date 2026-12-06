/** Adresse simple utilisable dans les champs email de l'API Resend. */
export function isValidEmail(value: string): boolean {
  if (value.length > 254) return false

  const match = /^([A-Z0-9.!#$%&'*+/=?^_`{|}~-]+)@([A-Z0-9.-]+)$/i.exec(value)
  if (!match || match[1].length > 64 || match[1].startsWith('.') || match[1].endsWith('.') || match[1].includes('..')) return false

  const labels = match[2].split('.')
  return labels.length >= 2 && labels.every(label =>
    label.length > 0 && label.length <= 63 && /^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(label),
  ) && /^[A-Z]{2,63}$/i.test(labels[labels.length - 1])
}
