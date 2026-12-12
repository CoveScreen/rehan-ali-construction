import { useEffect, useState } from 'react'
import { ArrowRight, ArrowUpRight, DraftingCompass, Menu, X } from 'lucide-react'
import ProjectJourney from './components/ProjectJourney'

function App() {
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const closeMenu = () => setMenuOpen(false)

  return (
    <div className="site-shell">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <a className="brand" href="#home" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">RA<span>.</span></span>
          <span className="brand-name">REHAN ALI <b>CONSTRUCTION</b></span>
        </a>
        <nav id="primary-navigation" className={menuOpen ? 'nav-links open' : 'nav-links'} aria-label="Main navigation">
          <a href="#approach" onClick={closeMenu}>How it works</a>
          <a href="#journey" onClick={closeMenu}>Project journey</a>
          <a href="#about" onClick={closeMenu}>About</a>
        </nav>
        <a className="nav-cta" href="#journey" onClick={closeMenu}>Build a concept <ArrowUpRight size={16} aria-hidden="true" /></a>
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
            <h1 id="hero-title">From first idea to a clearer <em>project conversation.</em></h1>
            <p className="hero-lead">
              Describe what you are considering, shape an illustrative concept, and leave with a
              useful project summary. No plans or prices are assumed.
            </p>
            <div className="hero-actions">
              <a className="button button-dark" href="#journey">Start your project journey <ArrowRight size={17} aria-hidden="true" /></a>
              <a className="text-button" href="#approach">See how it works</a>
            </div>
            <div className="hero-meta" aria-label="Five steps to prepare a project brief">
              <div><b>01</b><span>Discover</span></div>
              <div><b>02</b><span>Design</span></div>
              <div><b>03</b><span>Visualize</span></div>
              <div><b>04</b><span>Estimate</span></div>
              <div><b>05</b><span>Prepare a brief</span></div>
            </div>
          </div>
          <div className="hero-visual" role="img" aria-label="Abstract architectural forms in warm neutral tones">
            <div className="hero-art" aria-hidden="true">
              <div className="art-sun" />
              <div className="art-building art-building-back" />
              <div className="art-building art-building-front"><span /><span /><span /></div>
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
          <span>DISCOVER · DESIGN · VISUALIZE · ESTIMATE · PREPARE</span>
          <span>ILLUSTRATIVE TOOLS — NOT PROFESSIONAL PLANS OR QUOTES.</span>
        </div>

        <section className="section approach-section" id="approach" aria-labelledby="approach-title">
          <div className="section-heading">
            <div>
              <p className="eyebrow">A PRACTICAL STARTING POINT</p>
              <h2 id="approach-title">Good projects begin<br />with <em>good questions.</em></h2>
            </div>
            <p>Work through a few simple prompts at your own pace. The concept is a conversation aid: it does not confirm what can be built, what services are available, or what a project will cost.</p>
          </div>
          <div className="approach-grid">
            <article className="approach-card">
              <span className="card-number">01</span>
              <h3>Describe the idea</h3>
              <p>Capture the type of space you are thinking about and the questions you want to explore.</p>
            </article>
            <article className="approach-card">
              <span className="card-number">02</span>
              <h3>Shape a concept</h3>
              <p>Adjust a simple building form and room diagram using your own starting assumptions.</p>
            </article>
            <article className="approach-card">
              <span className="card-number">03</span>
              <h3>Prepare a summary</h3>
              <p>Review, save in this browser, or export the details before deciding what to do next.</p>
            </article>
          </div>
        </section>

        <ProjectJourney />

        <section className="about-band" id="about" aria-labelledby="about-title">
          <div className="about-mark" aria-hidden="true">RA<span>.</span></div>
          <div>
            <p className="eyebrow light">REHAN ALI CONSTRUCTION</p>
            <h2 id="about-title">Details, not <em>assumptions.</em></h2>
          </div>
          <p>Location, verified services, credentials, project examples, and additional contact details are intentionally not listed until confirmed. The name shown here is a working identity; confirm the legal business name before launch.</p>
        </section>
      </main>

      <footer className="footer">
        <a className="brand" href="#home">
          <span className="brand-mark" aria-hidden="true">RA<span>.</span></span>
          <span className="brand-name">REHAN ALI <b>CONSTRUCTION</b></span>
        </a>
        <span>START WITH A CLEARER BRIEF.</span>
        <span>© {new Date().getFullYear()} Rehan Ali Construction</span>
      </footer>
    </div>
  )
}

export default App
