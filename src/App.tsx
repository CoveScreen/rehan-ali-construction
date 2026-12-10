import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  DraftingCompass,
  Menu,
  Move3D,
  Pause,
  Play,
  RotateCcw,
  X
} from 'lucide-react'
import FloorPlan from './components/FloorPlan'
import type { HouseConfig } from './types'

const HouseScene = lazy(() => import('./components/HouseScene'))

const initialConfig: HouseConfig = {
  width: 12,
  depth: 16,
  floors: 2,
  bedrooms: 4,
  style: 'Modern',
  exterior: '#d5d1c5',
  roof: '#3e4943',
  stage: 4
}

const palette = [
  { color: '#d5d1c5', name: 'Stone' },
  { color: '#e7e2d7', name: 'Ivory' },
  { color: '#aaa99d', name: 'Concrete' },
  { color: '#c4a98a', name: 'Sand' },
  { color: '#87948b', name: 'Sage' }
]

const stages = ['Foundation', 'Structure', 'Walls', 'Roof', 'Finishing']

type Enquiry = { name: string; email: string; project: string; website: string }
type SubmissionState = 'idle' | 'submitting' | 'success' | 'error'

function App() {
  const [config, setConfig] = useState(initialConfig)
  const [menuOpen, setMenuOpen] = useState(false)
  const [tab, setTab] = useState<'exterior' | 'plan'>('exterior')
  const exteriorTabRef = useRef<HTMLButtonElement>(null)
  const planTabRef = useRef<HTMLButtonElement>(null)
  const studioRef = useRef<HTMLElement | null>(null)
  const [studioVisible, setStudioVisible] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [form, setForm] = useState<Enquiry>({ name: '', email: '', project: '', website: '' })
  const [submission, setSubmission] = useState<SubmissionState>('idle')
  const [notice, setNotice] = useState('')

  const projectLabel = useMemo(
    () => `${config.floors}-storey ${config.style.toLowerCase()} concept`,
    [config.floors, config.style]
  )

  useEffect(() => {
    if (!playing) return
    if (config.stage >= stages.length - 1) {
      setPlaying(false)
      return
    }
    const timer = window.setTimeout(
      () => setConfig(current => ({ ...current, stage: current.stage + 1 })),
      1200
    )
    return () => window.clearTimeout(timer)
  }, [config.stage, playing])

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const section = studioRef.current
    if (!section) return
    if (!('IntersectionObserver' in window)) {
      setStudioVisible(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setStudioVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '160px' })
    observer.observe(section)
    return () => observer.disconnect()
  }, [])

  const update = <Key extends keyof HouseConfig,>(key: Key, value: HouseConfig[Key]) => {
    setConfig(current => ({ ...current, [key]: value }))
  }

  const handleEnquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmission('submitting')
    setNotice('')
    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      })
      const result = await response.json().catch(() => ({})) as { error?: string }
      if (!response.ok) {
        const message = response.status === 503
          ? 'Enquiry email is not configured yet. Please try again later.'
          : response.status === 429
            ? 'Too many attempts. Please wait a little before trying again.'
            : result.error === 'invalid_input'
              ? 'Please check your details and add a little more project context.'
              : 'Your enquiry could not be sent. Please try again later.'
        setSubmission('error')
        setNotice(message)
        return
      }
      setSubmission('success')
      setNotice('Thank you. Your enquiry has been sent.')
      setForm({ name: '', email: '', project: '', website: '' })
    } catch {
      setSubmission('error')
      setNotice('We could not reach the enquiry service. Please try again later.')
    }
  }

  const closeMenu = () => setMenuOpen(false)
  const resetConcept = () => {
    setPlaying(false)
    setConfig(initialConfig)
  }
  const navigateViewTabs = (event: ReactKeyboardEvent<HTMLButtonElement>, current: 'exterior' | 'plan') => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const next = current === 'exterior' ? 'plan' : 'exterior'
    setTab(next)
    if (next === 'exterior') exteriorTabRef.current?.focus()
    else planTabRef.current?.focus()
  }

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <a className="brand" href="#home" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">RA<span>.</span></span>
          <span className="brand-name">REHAN ALI <b>CONSTRUCTION</b></span>
        </a>
        <nav id="primary-navigation" className={menuOpen ? 'nav-links open' : 'nav-links'} aria-label="Main navigation">
          <a href="#approach" onClick={closeMenu}>Approach</a>
          <a href="#studio" onClick={closeMenu}>Concept studio</a>
          <a href="#about" onClick={closeMenu}>About</a>
        </nav>
        <a className="nav-cta" href="#contact">Start an enquiry <ArrowUpRight size={16} aria-hidden="true" /></a>
        <button
          className="menu-toggle"
          type="button"
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-controls="primary-navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(open => !open)}
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>
      </header>

      <main id="main">
        <section className="hero" id="home" aria-labelledby="hero-title">
          <div className="hero-copy">
            <p className="eyebrow"><span aria-hidden="true" /> A PLACE TO BEGIN</p>
            <h1 id="hero-title">A clearer first step for your <em>next space.</em></h1>
            <p className="hero-lead">
              Share what you have in mind, explore an illustrative concept, and use the details
              that matter to start a project conversation.
            </p>
            <div className="hero-actions">
              <a className="button button-dark" href="#contact">Tell us about your project <ArrowRight size={17} aria-hidden="true" /></a>
              <a className="text-button" href="#studio">Explore the concept studio <Move3D size={17} aria-hidden="true" /></a>
            </div>
            <div className="hero-meta" aria-label="A simple project starting point">
              <div><b>01</b><span>Share your brief</span></div>
              <div><b>02</b><span>Explore a concept</span></div>
              <div><b>03</b><span>Start a conversation</span></div>
            </div>
          </div>
          <div className="hero-visual" role="img" aria-label="Abstract architectural forms in warm neutral tones">
            <div className="hero-art" aria-hidden="true">
              <div className="art-sun" />
              <div className="art-building art-building-back" />
              <div className="art-building art-building-front">
                <span /><span /><span />
              </div>
              <div className="art-ground" />
            </div>
            <div className="hero-image-label">
              <span>AN IDEA TAKES SHAPE</span>
              <b>Start with the essentials.</b>
            </div>
            <div className="hero-stamp" aria-hidden="true"><DraftingCompass size={22} /><span>SPACE<br />TO THINK</span></div>
          </div>
        </section>

        <div className="intro-strip">
          <span>THOUGHTFUL QUESTIONS. A CLEARER BRIEF.</span>
          <span>NO UNVERIFIED PROJECT CLAIMS OR SAMPLE TESTIMONIALS.</span>
        </div>

        <section className="section approach-section" id="approach" aria-labelledby="approach-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">A USEFUL PLACE TO START</p>
              <h2 id="approach-title">Good projects begin<br />with <em>good questions.</em></h2>
            </div>
            <p>Every project is different. A few practical details can help shape a more useful first conversation—there is no need to have every answer yet.</p>
          </div>
          <div className="approach-grid">
            <article className="approach-card">
              <span className="card-number">01</span>
              <h3>Your priorities</h3>
              <p>Describe what matters to you, what you already know, and what is still taking shape.</p>
            </article>
            <article className="approach-card">
              <span className="card-number">02</span>
              <h3>Project context</h3>
              <p>Share the type of space and any size, timing, or planning details you have to hand.</p>
            </article>
            <article className="approach-card">
              <span className="card-number">03</span>
              <h3>A next conversation</h3>
              <p>Send an enquiry when you are ready to discuss the possibilities and what comes next.</p>
            </article>
          </div>
        </section>

        <section ref={studioRef} className="studio-section" id="studio" aria-labelledby="studio-title">
          <div className="studio-top">
            <div>
              <p className="eyebrow light"><span aria-hidden="true" /> INTERACTIVE CONCEPT EXPLORER</p>
              <h2 id="studio-title">Explore a shape.<br /><em>Not a set of plans.</em></h2>
            </div>
            <p>Adjust a simple, browser-rendered model to explore proportions and finishes. This is a visual concept only—not architectural, structural, or engineering advice.</p>
          </div>
          <div className="studio-workspace">
            <aside className="studio-controls" aria-label="Concept controls">
              <div className="control-head">
                <div><span className="tiny-label">ILLUSTRATIVE CONCEPT</span><h3>Shape the preview</h3></div>
                <span className="step-tag">LIVE</span>
              </div>
              <div className="control-group">
                <span className="field-label">Exterior style</span>
                <div className="style-options" role="group" aria-label="Exterior style">
                  {(['Modern', 'Contemporary', 'Classic'] as const).map(style => (
                    <button
                      key={style}
                      type="button"
                      className={config.style === style ? 'style-option active' : 'style-option'}
                      aria-pressed={config.style === style}
                      onClick={() => update('style', style)}
                    >{style}</button>
                  ))}
                </div>
              </div>
              <div className="field-row">
                <label className="field-label" htmlFor="plot-width">
                  <span>Width <b>{config.width} m</b></span>
                  <input id="plot-width" type="range" min="8" max="20" value={config.width} onChange={event => update('width', Number(event.target.value))} />
                </label>
                <label className="field-label" htmlFor="plot-depth">
                  <span>Depth <b>{config.depth} m</b></span>
                  <input id="plot-depth" type="range" min="10" max="25" value={config.depth} onChange={event => update('depth', Number(event.target.value))} />
                </label>
              </div>
              <div className="field-row">
                <label className="field-label" htmlFor="floor-count">
                  Floors
                  <select id="floor-count" value={config.floors} onChange={event => update('floors', Number(event.target.value))}>
                    <option value={1}>Single storey</option><option value={2}>Two storey</option><option value={3}>Three storey</option>
                  </select>
                </label>
                <label className="field-label" htmlFor="bedroom-count">
                  Bedrooms
                  <select id="bedroom-count" value={config.bedrooms} onChange={event => update('bedrooms', Number(event.target.value))}>
                    {[2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count} bedrooms</option>)}
                  </select>
                </label>
              </div>
              <div className="control-group">
                <span className="field-label">Exterior palette</span>
                <div className="swatches" role="group" aria-label="Exterior palette">
                  {palette.map(swatch => (
                    <button
                      key={swatch.color}
                      type="button"
                      className={config.exterior === swatch.color ? 'swatch selected' : 'swatch'}
                      style={{ backgroundColor: swatch.color }}
                      aria-label={swatch.name}
                      aria-pressed={config.exterior === swatch.color}
                      onClick={() => update('exterior', swatch.color)}
                    />
                  ))}
                </div>
              </div>
              <p className="control-note"><Check size={14} aria-hidden="true" /> Changes update the visual preview only.</p>
            </aside>

            <div className="studio-preview">
              <div className="preview-toolbar">
                <div className="preview-tabs" role="tablist" aria-label="Concept view">
                  <button ref={exteriorTabRef} type="button" id="tab-exterior" role="tab" tabIndex={tab === 'exterior' ? 0 : -1} aria-selected={tab === 'exterior'} aria-controls="preview-panel" onKeyDown={event => navigateViewTabs(event, 'exterior')} onClick={() => setTab('exterior')}>3D MODEL</button>
                  <button ref={planTabRef} type="button" id="tab-plan" role="tab" tabIndex={tab === 'plan' ? 0 : -1} aria-selected={tab === 'plan'} aria-controls="preview-panel" onKeyDown={event => navigateViewTabs(event, 'plan')} onClick={() => setTab('plan')}>ILLUSTRATIVE LAYOUT</button>
                </div>
                <span className="preview-status"><i aria-hidden="true" /> LOCAL PREVIEW</span>
              </div>
              <div className="preview-stage" id="preview-panel" role="tabpanel" aria-labelledby={tab === 'exterior' ? 'tab-exterior' : 'tab-plan'} tabIndex={0}>
                {tab === 'exterior' ? (
                  studioVisible
                    ? <Suspense fallback={<div className="scene-loading" role="status">Preparing the illustrative 3D preview…</div>}><HouseScene config={config} /></Suspense>
                    : <div className="scene-loading">The 3D concept loads when this section is in view.</div>
                ) : (
                  <div className="plan-view">
                    <div className="plan-caption"><span>ILLUSTRATIVE LAYOUT · NOT TO SCALE</span><b>{config.width}m × {config.depth}m</b></div>
                    <FloorPlan config={config} />
                    <div className="plan-legend"><span>Living area</span><span>Private spaces</span><span>Bathroom</span></div>
                  </div>
                )}
              </div>
              <div className="preview-footer">
                <div><span className="tiny-label">CURRENT CONCEPT</span><b>{projectLabel}</b></div>
                <div className="preview-actions">
                  <button type="button" onClick={resetConcept} aria-label="Reset concept controls"><RotateCcw size={16} aria-hidden="true" /></button>
                  <button
                    type="button"
                    onClick={() => {
                      if (playing) setPlaying(false)
                      else {
                        if (config.stage >= stages.length - 1) update('stage', 0)
                        setPlaying(true)
                      }
                    }}
                    className={playing ? 'playing' : ''}
                    aria-label={playing ? 'Pause stage preview' : 'Play stage preview'}
                    aria-pressed={playing}
                  >{playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}</button>
                </div>
              </div>
              <div className="construction-timeline">
                <div className="timeline-title"><span>ILLUSTRATIVE MODEL STAGES</span><b>STAGE {config.stage + 1} / {stages.length}</b></div>
                <input aria-label="Illustrative model stage" type="range" min="0" max={stages.length - 1} value={config.stage} onChange={event => update('stage', Number(event.target.value))} />
                <div className="timeline-labels">
                  {stages.map((stage, index) => (
                    <button type="button" className={config.stage === index ? 'selected' : ''} key={stage} aria-pressed={config.stage === index} onClick={() => update('stage', index)}>{stage}</button>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <p className="studio-disclaimer">Concept visualization only. Room placement, dimensions, materials, and construction stages are illustrative and are not reviewed or suitable for construction, permits, or engineering.</p>
        </section>

        <section className="about-band" id="about" aria-labelledby="about-title">
          <div className="about-mark" aria-hidden="true">RA<span>.</span></div>
          <div>
            <p className="eyebrow light">REHAN ALI CONSTRUCTION</p>
            <h2 id="about-title">Details, not <em>assumptions.</em></h2>
          </div>
          <p>Location, verified services, credentials, project examples, and additional contact details are intentionally not listed until confirmed. The name shown here is the requested working identity; confirm the legal business name before launch.</p>
        </section>

        <section className="section contact-section" id="contact" aria-labelledby="contact-title">
          <div className="contact-copy">
            <p className="eyebrow">PROJECT ENQUIRY</p>
            <h2 id="contact-title">Tell us what you have <em>in mind.</em></h2>
            <p>Share a few details to begin. Include what you know about the space, your priorities, and the questions you would like to discuss.</p>
            <div className="contact-detail">
              <span>CONTACT DETAILS</span>
              <b>Email and phone are awaiting confirmation.</b>
            </div>
          </div>
          <form className="contact-form" onSubmit={handleEnquiry} aria-describedby="form-privacy form-status">
            <label htmlFor="enquiry-name">Your name
              <input id="enquiry-name" name="name" autoComplete="name" required minLength={2} maxLength={100} value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))} placeholder="Name" />
            </label>
            <label htmlFor="enquiry-email">Email address
              <input id="enquiry-email" name="email" type="email" autoComplete="email" required maxLength={254} value={form.email} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} placeholder="you@example.com" />
            </label>
            <label htmlFor="enquiry-project">A little about your project
              <textarea id="enquiry-project" name="project" required minLength={10} maxLength={4000} rows={5} value={form.project} onChange={event => setForm(current => ({ ...current, project: event.target.value }))} placeholder="What are you planning, and what would you like to discuss?" />
            </label>
            <div className="honeypot" aria-hidden="true">
              <label htmlFor="enquiry-website">Leave this field empty
                <input id="enquiry-website" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={event => setForm(current => ({ ...current, website: event.target.value }))} />
              </label>
            </div>
            <button className="button button-dark" type="submit" disabled={submission === 'submitting'}>
              {submission === 'submitting' ? 'Sending enquiry…' : 'Send enquiry'}
              {submission === 'submitting' ? <span className="spinner" aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}
            </button>
            <p id="form-status" className={`form-notice ${submission}`} role="status" aria-live="polite">{notice}</p>
            <small id="form-privacy">Your message is emailed to the configured enquiry address and is not stored by this website.</small>
          </form>
        </section>
      </main>

      <footer className="footer">
        <a className="brand" href="#home">
          <span className="brand-mark" aria-hidden="true">RA<span>.</span></span>
          <span className="brand-name">REHAN ALI <b>CONSTRUCTION</b></span>
        </a>
        <span>START WITH A CONVERSATION.</span>
        <span>© {new Date().getFullYear()} Rehan Ali Construction</span>
      </footer>
    </div>
  )
}

export default App
