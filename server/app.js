import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import express from 'express'
import rateLimit from 'express-rate-limit'
import helmet from 'helmet'
import { z } from 'zod'

const enquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  project: z.string().trim().min(10).max(4000),
  website: z.string().max(300).optional().default('')
}).strict()

export function createApp({ transporter = null, from = '', recipient = '', staticDirectory = null, trustProxyHops = 0 } = {}) {
  const app = express()
  app.set('trust proxy', trustProxyHops)
  const enquiryLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'too_many_requests' }
  })
  app.disable('x-powered-by')
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"]
      }
    }
  }))
  app.use(express.json({ limit: '12kb', strict: true }))

  app.get('/api/enquiries/status', (_request, response) => {
    response.json({ available: Boolean(transporter && from && recipient) })
  })

  app.post('/api/enquiries', enquiryLimiter, async (request, response) => {
    const result = enquirySchema.safeParse(request.body)
    if (!result.success) {
      response.status(400).json({ error: 'invalid_input' })
      return
    }

    const enquiry = result.data
    if (enquiry.website) {
      response.status(202).json({ ok: true })
      return
    }

    if (!transporter || !from || !recipient) {
      response.status(503).json({ error: 'delivery_unavailable' })
      return
    }

    try {
      await transporter.sendMail({
        from,
        to: recipient,
        replyTo: enquiry.email,
        subject: 'New website enquiry',
        text: [
          `Name: ${enquiry.name}`,
          `Email: ${enquiry.email}`,
          '',
          'Project details:',
          enquiry.project
        ].join('\n')
      })
      response.status(202).json({ ok: true })
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown'
      console.error('SMTP enquiry delivery failed', { code })
      response.status(502).json({ error: 'delivery_failed' })
    }
  })

  if (staticDirectory && existsSync(resolve(staticDirectory, 'index.html'))) {
    app.use(express.static(staticDirectory, { index: false, maxAge: '1h' }))
    app.get('*', (request, response, next) => {
      if (request.path.startsWith('/api/')) {
        response.status(404).json({ error: 'not_found' })
        return
      }
      response.sendFile(resolve(staticDirectory, 'index.html'), error => {
        if (error) next(error)
      })
    })
  } else {
    app.use('/api', (_request, response) => response.status(404).json({ error: 'not_found' }))
    app.use((_request, response) => response.status(404).type('text').send('Not found'))
  }

  app.use((error, _request, response, _next) => {
    if (error?.type === 'entity.too.large') {
      response.status(413).json({ error: 'request_too_large' })
      return
    }
    if (error instanceof SyntaxError && 'body' in error) {
      response.status(400).json({ error: 'invalid_json' })
      return
    }
    console.error('Unhandled request error', {
      code: error && typeof error === 'object' && 'code' in error ? String(error.code) : 'unknown'
    })
    response.status(500).json({ error: 'internal_error' })
  })

  return app
}
