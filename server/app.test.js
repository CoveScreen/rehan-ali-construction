import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApp } from './app.js'

async function withServer(options, run) {
  const server = createApp(options).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  try {
    await run(`http://127.0.0.1:${address.port}`)
  } finally {
    server.close()
    server.closeAllConnections()
  }
}

const validEnquiry = {
  name: 'Jordan Example',
  email: 'jordan@example.com',
  project: 'I am planning a new home and would like to discuss the first steps.',
  website: ''
}

test('valid enquiries are delivered by email without being stored', async () => {
  const sent = []
  const transporter = { sendMail: async message => sent.push(message) }
  await withServer({ transporter, from: 'site@example.com', recipient: 'enquiries@example.com' }, async url => {
    const response = await fetch(`${url}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validEnquiry)
    })
    assert.equal(response.status, 202)
    assert.deepEqual(await response.json(), { ok: true })
  })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'enquiries@example.com')
  assert.equal(sent[0].replyTo, 'jordan@example.com')
  assert.match(sent[0].text, /planning a new home/)
})

test('invalid input is rejected before the mailer is called', async () => {
  let sendCount = 0
  await withServer({
    transporter: { sendMail: async () => { sendCount += 1 } },
    from: 'site@example.com',
    recipient: 'enquiries@example.com'
  }, async url => {
    const response = await fetch(`${url}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validEnquiry, email: 'not-an-email' })
    })
    assert.equal(response.status, 400)
    assert.deepEqual(await response.json(), { error: 'invalid_input' })
  })
  assert.equal(sendCount, 0)
})

test('delivery is explicitly unavailable until SMTP is configured', async () => {
  await withServer({}, async url => {
    const status = await fetch(`${url}/api/enquiries/status`)
    assert.deepEqual(await status.json(), { available: false })
    const response = await fetch(`${url}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validEnquiry)
    })
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: 'delivery_unavailable' })
  })
})

test('honeypot submissions are acknowledged without sending email', async () => {
  let sendCount = 0
  await withServer({
    transporter: { sendMail: async () => { sendCount += 1 } },
    from: 'site@example.com',
    recipient: 'enquiries@example.com'
  }, async url => {
    const response = await fetch(`${url}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...validEnquiry, website: 'bot-filled-this' })
    })
    assert.equal(response.status, 202)
  })
  assert.equal(sendCount, 0)
})

test('SMTP errors return a sanitized failure and are not reported as success', async () => {
  await withServer({
    transporter: { sendMail: async () => { throw Object.assign(new Error('private relay details'), { code: 'ECONNECTION' }) } },
    from: 'site@example.com',
    recipient: 'enquiries@example.com'
  }, async url => {
    const response = await fetch(`${url}/api/enquiries`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validEnquiry)
    })
    assert.equal(response.status, 502)
    assert.deepEqual(await response.json(), { error: 'delivery_failed' })
  })
})

test('enquiry rate limit blocks repeated requests', async () => {
  await withServer({}, async url => {
    let response
    for (let attempt = 0; attempt < 6; attempt += 1) {
      response = await fetch(`${url}/api/enquiries`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validEnquiry)
      })
    }
    assert.equal(response.status, 429)
    assert.deepEqual(await response.json(), { error: 'too_many_requests' })
  })
})

test('production static hosting serves deep links but not missing API routes as HTML', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'construction-site-'))
  await mkdir(join(directory, 'assets'))
  await writeFile(join(directory, 'index.html'), '<!doctype html><title>Construction site</title>')
  await writeFile(join(directory, 'assets', 'app.js'), 'window.siteReady = true')
  try {
    await withServer({ staticDirectory: directory }, async url => {
      const deepLink = await fetch(`${url}/contact`)
      assert.equal(deepLink.status, 200)
      assert.match(await deepLink.text(), /Construction site/)
      const asset = await fetch(`${url}/assets/app.js`)
      assert.equal(await asset.text(), 'window.siteReady = true')
      const missingApi = await fetch(`${url}/api/missing`)
      assert.equal(missingApi.status, 404)
      assert.deepEqual(await missingApi.json(), { error: 'not_found' })
    })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})
