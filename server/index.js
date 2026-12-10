import 'dotenv/config'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import nodemailer from 'nodemailer'
import { z } from 'zod'
import { createApp } from './app.js'

const requiredMailSettings = [
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_USER',
  'SMTP_PASSWORD',
  'SMTP_FROM',
  'ENQUIRY_TO_EMAIL'
]
const missingSettings = requiredMailSettings.filter(name => !process.env[name]?.trim())
const configured = missingSettings.length === 0

if (!configured) {
  console.warn(`SMTP delivery is disabled; configure: ${missingSettings.join(', ')}`)
}

let transporter = null
let from = ''
let recipient = ''

if (configured) {
  const port = Number(process.env.SMTP_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer between 1 and 65535.')
  }
  const emailAddress = z.string().email()
  if (!emailAddress.safeParse(process.env.SMTP_FROM).success ||
      !emailAddress.safeParse(process.env.ENQUIRY_TO_EMAIL).success) {
    throw new Error('SMTP_FROM and ENQUIRY_TO_EMAIL must be valid email addresses.')
  }
  if (process.env.SMTP_SECURE && !['true', 'false'].includes(process.env.SMTP_SECURE)) {
    throw new Error('SMTP_SECURE must be either true or false.')
  }
  const secure = process.env.SMTP_SECURE === 'true'
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD
    }
  })
  from = process.env.SMTP_FROM
  recipient = process.env.ENQUIRY_TO_EMAIL
}

const trustProxyHops = process.env.TRUST_PROXY_HOPS ? Number(process.env.TRUST_PROXY_HOPS) : 0
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
  throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.')
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = createApp({
  transporter,
  from,
  recipient,
  trustProxyHops,
  staticDirectory: resolve(projectRoot, 'dist')
})
const port = Number(process.env.PORT || 3001)

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Rehan Ali Construction server listening on port ${port}`)
})
