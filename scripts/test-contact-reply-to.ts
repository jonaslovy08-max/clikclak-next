import assert from 'node:assert/strict'
import { NextRequest } from 'next/server'

/* eslint-disable @typescript-eslint/no-require-imports -- Routes chargées après injection des faux services. */

// La route est exercée sans Redis ni envoi réel : on capture le corps remis à Resend.
const limiterPath = require.resolve('../lib/contact/rateLimiter.ts')
require.cache[limiterPath] = {
  id: limiterPath,
  filename: limiterPath,
  loaded: true,
  exports: { checkContactRateLimit: async () => ({ success: true, retryAfter: 0 }) },
} as NodeModule

let stripeCustomerEmail: string | null = 'client@example.com'
const stripePath = require.resolve('../lib/stripe.ts')
require.cache[stripePath] = {
  id: stripePath,
  filename: stripePath,
  loaded: true,
  exports: {
    getStripe: () => ({
      webhooks: { constructEvent: () => ({
        type: 'checkout.session.completed',
        data: { object: {
          id: 'cs_test',
          metadata: { orderReference: 'CC-TEST' },
          customer_details: { email: stripeCustomerEmail, name: 'Client Test' },
        } },
      }) },
      checkout: { sessions: { listLineItems: async () => ({ data: [] }) } },
    }),
  },
} as NodeModule

const { POST } = require('../app/api/contact/route.ts') as typeof import('../app/api/contact/route')
const { POST: stripePOST } = require('../app/api/stripe/webhook/route.ts') as typeof import('../app/api/stripe/webhook/route')
const { isValidEmail } = require('../lib/contact/isValidEmail.ts') as typeof import('../lib/contact/isValidEmail')

process.env.CHATBOT_RATE_LIMIT_SALT = 'test-salt-at-least-16-chars'
process.env.CONTACT_FROM_EMAIL = 'noreply@clikclak.ch'
process.env.CONTACT_TO_EMAIL = 'info@clikclak.ch'
process.env.CONTACT_BUYBACK_EMAIL = 'rachat@clikclak.ch'
process.env.CONTACT_COURIER_EMAIL = 'coursier@clikclak.ch'
process.env.CONTACT_DEPANNAGE_EMAIL = 'depannage@clikclak.ch'
process.env.CONTACT_B2B_EMAIL = 'entreprises@clikclak.ch'
process.env.RESEND_API_KEY = 'test-key'
process.env.STRIPE_WEBHOOK_SECRET = 'test-stripe-secret'
Object.assign(process.env, { NODE_ENV: 'test' })
delete process.env.TURNSTILE_SECRET_KEY

type Mail = { from: string; to: string[]; reply_to?: string; replyTo?: string; subject: string }
const sent: Mail[] = []
const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  assert.equal(String(input), 'https://api.resend.com/emails')
  sent.push(JSON.parse(String(init?.body)) as Mail)
  return new Response(JSON.stringify({ id: 'test-email-id' }), { status: 200 })
}

async function submit(fields: Record<string, unknown>) {
  const req = new NextRequest('http://localhost/api/contact', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1' },
    body: JSON.stringify({ name: 'Client Test', email: 'client@example.com', message: 'Bonjour', consent: true, _hp: '', ...fields }),
  })
  return POST(req)
}

async function main() {
  try {
    const cases = [
      [{}, 'info@clikclak.ch'],
      [{ serviceLabel: 'Dépannage à domicile' }, 'depannage@clikclak.ch'],
      [{ serviceLabel: 'Service de coursier', within50km: true }, 'coursier@clikclak.ch'],
      [{ serviceLabel: 'Contact B2B' }, 'entreprises@clikclak.ch'],
      [{ serviceLabel: 'Estimation rachat appareil', paymentPref: 'Virement', deliveryMode: 'En magasin' }, 'rachat@clikclak.ch'],
    ] as const

    for (const [fields, recipient] of cases) {
      sent.length = 0
      const response = await submit(fields)
      assert.equal(response.status, 200, JSON.stringify(fields))
      assert.equal(sent[0]?.from, 'ClikClak Contact <noreply@clikclak.ch>')
      assert.deepEqual(sent[0]?.to, [recipient])
      assert.equal(sent[0]?.reply_to, 'client@example.com')
      assert.equal(sent[0]?.replyTo, undefined)
    }

    for (const email of ['client@example.com\r\nBcc:evil@example.com', 'a@example.com,b@example.com', 'a..b@example.com', `${'a'.repeat(245)}@example.com`]) {
      sent.length = 0
      const response = await submit({ email })
      assert.equal(response.status, 422, email)
      assert.equal(sent.length, 0)
      assert.equal(isValidEmail(email), false)
    }

    for (const [email, expectedReplyTo] of [
      ['client@example.com', 'client@example.com'],
      [null, undefined],
    ] as const) {
      stripeCustomerEmail = email
      sent.length = 0
      const response = await stripePOST(new NextRequest('http://localhost/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 'test-signature' },
        body: '{}',
      }))
      assert.equal(response.status, 200)
      assert.equal(sent[0]?.from, 'ClikClak Shop <noreply@clikclak.ch>')
      assert.deepEqual(sent[0]?.to, ['info@clikclak.ch'])
      assert.equal(sent[0]?.reply_to, expectedReplyTo)
    }

    console.log('OK : cinq parcours de contact, commande, champs from/to/reply_to, adresses invalides')
  } finally {
    globalThis.fetch = originalFetch
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
