/* ============================================================
   TUNGSTON FORGERY — GUI Visual HTML Website Builder & Theme Engine
   100% Client-Side Safe DOM Designer (XSS-isolated Design vs Live Preview)
   ============================================================ */

const FORGERY_BASE_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif; line-height: 1.55; color: #111827; background: #ffffff; }
img { max-width: 100%; height: auto; display: block; }
a { color: inherit; }
.fg-wrap { max-width: 1120px; margin: 0 auto; padding: 28px 20px; }
.fg-nav { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; padding: 16px 24px; border-bottom: 1px solid rgba(0,0,0,0.12); }
.fg-nav-links { display: flex; align-items: center; flex-wrap: wrap; gap: 18px; font-size: 0.92rem; font-weight: 600; text-decoration: none; }
.fg-brand { font-weight: 900; font-size: 1.15rem; letter-spacing: -0.02em; text-decoration: none; }
.fg-hero { padding: 64px 24px; text-align: center; max-width: 900px; margin: 0 auto; }
.fg-hero h1 { font-size: clamp(2rem, 5vw, 3.4rem); line-height: 1.08; margin: 12px 0 16px; letter-spacing: -0.03em; font-weight: 900; }
.fg-hero p { font-size: 1.05rem; opacity: 0.85; max-width: 60ch; margin: 0 auto 24px; }
.fg-badge { display: inline-block; padding: 4px 12px; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; border-radius: 999px; background: #111827; color: #ffffff; }
.fg-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
.fg-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 11px 22px; font-weight: 800; font-size: 0.9rem; cursor: pointer; text-decoration: none; border: 2px solid #111827; background: #111827; color: #ffffff; border-radius: 8px; transition: transform 0.14s ease, opacity 0.14s ease; }
.fg-btn:hover { transform: translateY(-1px); opacity: 0.94; }
.fg-btn-ghost { background: transparent; color: inherit; border: 2px solid currentColor; }
.fg-grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 18px; }
.fg-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 22px; align-items: center; }
.fg-bento { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.fg-bento-wide { grid-column: span 2; }
@media (max-width: 720px) { .fg-bento-wide { grid-column: span 1; } }
.fg-card { padding: 22px; border: 1px solid rgba(0,0,0,0.14); border-radius: 12px; background: rgba(255,255,255,0.92); }
.fg-card h3 { margin: 8px 0; font-size: 1.15rem; font-weight: 800; }
.fg-card p { margin: 0; font-size: 0.92rem; opacity: 0.84; }
.fg-price { font-size: 2rem; font-weight: 900; margin: 8px 0 12px; }
.fg-list { list-style: none; padding: 0; margin: 0 0 18px; display: flex; flex-direction: column; gap: 7px; font-size: 0.88rem; }
.fg-form { display: flex; flex-direction: column; gap: 12px; max-width: 520px; margin: 0 auto; }
.fg-input { width: 100%; padding: 11px 13px; border: 1.5px solid rgba(0,0,0,0.22); border-radius: 8px; font: inherit; font-size: 0.94rem; background: #ffffff; color: inherit; }
.fg-faq-item { border: 1px solid rgba(0,0,0,0.15); border-radius: 10px; padding: 16px 18px; }
.fg-faq-item summary { font-weight: 800; cursor: pointer; }
.fg-footer { padding: 28px 24px; border-top: 1px solid rgba(0,0,0,0.12); display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; font-size: 0.85rem; opacity: 0.8; }
`;

const FORGERY_THEMES = {
  original: { name: 'Original / Clean', swatch: 'linear-gradient(135deg,#fff,#e5e7eb)', css: '' },
  brutalism: {
    name: 'Brutalism',
    swatch: 'linear-gradient(135deg,#FFB800,#0B0C0D)',
    css: `
html, body { background: #EEEEE6 !important; color: #0B0C0D !important; font-family: 'IBM Plex Mono', 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', ui-monospace, Menlo, monospace !important; }
.fg-nav, .fg-footer { border-color: #0B0C0D !important; border-width: 2px !important; background: #E4E4DC !important; }
.fg-card, .fg-faq-item, .fg-input, input:not([type=checkbox]), textarea, select { border: 2px solid #0B0C0D !important; border-radius: 0 !important; box-shadow: 5px 5px 0 #0B0C0D !important; background: #FFFFFF !important; color: #0B0C0D !important; }
.fg-btn, button { border: 2px solid #0B0C0D !important; border-radius: 0 !important; background: #FFB800 !important; color: #0B0C0D !important; box-shadow: 4px 4px 0 #0B0C0D !important; font-weight: 900 !important; }
.fg-btn-ghost { background: #EEEEE6 !important; color: #0B0C0D !important; }
.fg-badge { border: 2px solid #0B0C0D !important; border-radius: 0 !important; background: #0B0C0D !important; color: #FFB800 !important; }
`,
  },
  glassmorphism: {
    name: 'Glassmorphism',
    swatch: 'linear-gradient(135deg,#38bdf8,#6366f1)',
    css: `
html, body { background: radial-gradient(circle at 12% 15%, #312e81 0%, #0f172a 48%, #064e3b 100%) fixed !important; color: #f8fafc !important; }
.fg-nav, .fg-footer { background: rgba(15,23,42,0.55) !important; backdrop-filter: blur(18px) !important; -webkit-backdrop-filter: blur(18px) !important; border-color: rgba(255,255,255,0.16) !important; }
.fg-card, .fg-faq-item { background: rgba(255,255,255,0.11) !important; backdrop-filter: blur(18px) !important; -webkit-backdrop-filter: blur(18px) !important; border: 1px solid rgba(255,255,255,0.22) !important; border-radius: 18px !important; box-shadow: 0 12px 34px rgba(0,0,0,0.32) !important; color: #f8fafc !important; }
.fg-input { background: rgba(255,255,255,0.12) !important; border: 1px solid rgba(255,255,255,0.25) !important; color: #ffffff !important; border-radius: 12px !important; }
.fg-input::placeholder { color: rgba(255,255,255,0.6) !important; }
.fg-btn { background: rgba(255,255,255,0.22) !important; border: 1px solid rgba(255,255,255,0.36) !important; backdrop-filter: blur(10px) !important; color: #ffffff !important; border-radius: 999px !important; }
.fg-btn-ghost { background: rgba(255,255,255,0.06) !important; }
.fg-badge { background: rgba(56,189,248,0.24) !important; border: 1px solid rgba(125,211,252,0.5) !important; color: #e0f2fe !important; }
`,
  },
  neumorphism: {
    name: 'Neumorphism',
    swatch: 'linear-gradient(135deg,#f0f4f8,#cbd5e1)',
    css: `
html, body { background: #e0e5ec !important; color: #2d3748 !important; }
.fg-nav, .fg-footer { background: #e0e5ec !important; border: none !important; box-shadow: 0 4px 12px rgba(163,177,198,0.45) !important; }
.fg-card, .fg-faq-item { background: #e0e5ec !important; border: none !important; border-radius: 20px !important; box-shadow: 9px 9px 18px #b8bec7, -9px -9px 18px #ffffff !important; color: #2d3748 !important; }
.fg-input { background: #e0e5ec !important; border: none !important; border-radius: 14px !important; box-shadow: inset 5px 5px 10px #b8bec7, inset -5px -5px 10px #ffffff !important; color: #2d3748 !important; }
.fg-btn { background: #e0e5ec !important; color: #1e293b !important; border: none !important; border-radius: 14px !important; box-shadow: 6px 6px 12px #b8bec7, -6px -6px 12px #ffffff !important; }
.fg-btn:hover { box-shadow: 3px 3px 6px #b8bec7, -3px -3px 6px #ffffff !important; }
.fg-badge { background: #e0e5ec !important; color: #3b82f6 !important; box-shadow: inset 3px 3px 6px #b8bec7, inset -3px -3px 6px #ffffff !important; }
`,
  },
  minimal: {
    name: 'Minimal Swiss',
    swatch: 'linear-gradient(135deg,#ffffff,#18181b)',
    css: `
html, body { background: #ffffff !important; color: #09090b !important; font-family: 'Inter', system-ui, 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif !important; }
.fg-nav, .fg-footer { background: #ffffff !important; border-color: #e4e4e7 !important; }
.fg-card, .fg-faq-item { background: #fafafa !important; border: 1px solid #e4e4e7 !important; border-radius: 8px !important; box-shadow: none !important; }
.fg-input { background: #ffffff !important; border: 1px solid #d4d4d8 !important; border-radius: 6px !important; }
.fg-btn { background: #09090b !important; color: #ffffff !important; border-color: #09090b !important; border-radius: 6px !important; }
.fg-btn-ghost { background: #ffffff !important; color: #09090b !important; border-color: #d4d4d8 !important; }
.fg-badge { background: #f4f4f5 !important; color: #18181b !important; border: 1px solid #e4e4e7 !important; }
`,
  },
  cyberpunk: {
    name: 'Cyberpunk',
    swatch: 'linear-gradient(135deg,#00f5d4,#ff2a85)',
    css: `
html, body { background: #050510 !important; color: #e2f8ff !important; font-family: 'IBM Plex Mono', 'Noto Color Emoji', 'Apple Color Emoji', 'Segoe UI Emoji', ui-monospace, monospace !important; }
.fg-nav, .fg-footer { background: #09091c !important; border-color: #00f5d4 !important; box-shadow: 0 0 18px rgba(0,245,212,0.18) !important; }
.fg-card, .fg-faq-item { background: #0b0d24 !important; border: 1.5px solid #00f5d4 !important; border-radius: 4px !important; box-shadow: 0 0 22px rgba(0,245,212,0.15), inset 0 0 12px rgba(255,42,133,0.08) !important; color: #e2f8ff !important; }
.fg-input { background: #070818 !important; border: 1.5px solid #ff2a85 !important; color: #00f5d4 !important; border-radius: 4px !important; }
.fg-btn { background: #ff2a85 !important; border: 1.5px solid #ff2a85 !important; color: #ffffff !important; border-radius: 4px !important; box-shadow: 0 0 16px rgba(255,42,133,0.45) !important; }
.fg-btn-ghost { background: transparent !important; border-color: #00f5d4 !important; color: #00f5d4 !important; box-shadow: 0 0 12px rgba(0,245,212,0.25) !important; }
.fg-badge { background: rgba(0,245,212,0.16) !important; border: 1px solid #00f5d4 !important; color: #00f5d4 !important; }
`,
  },
  claymorphism: {
    name: 'Claymorphism',
    swatch: 'linear-gradient(135deg,#fed7aa,#fbcfe8)',
    css: `
html, body { background: linear-gradient(160deg, #fff1f2 0%, #fef3c7 100%) fixed !important; color: #3f2e2e !important; }
.fg-nav, .fg-footer { background: rgba(255,255,255,0.72) !important; border: none !important; }
.fg-card, .fg-faq-item { background: #ffffff !important; border: none !important; border-radius: 28px !important; box-shadow: 10px 12px 24px rgba(234,88,12,0.12), inset -6px -6px 14px rgba(251,146,60,0.16), inset 6px 6px 14px rgba(255,255,255,0.95) !important; }
.fg-input { background: #fffaf5 !important; border: none !important; border-radius: 18px !important; box-shadow: inset 4px 4px 10px rgba(0,0,0,0.08), inset -4px -4px 10px #ffffff !important; }
.fg-btn { background: #fb7185 !important; color: #ffffff !important; border: none !important; border-radius: 20px !important; box-shadow: 6px 8px 16px rgba(251,113,133,0.35), inset -3px -3px 8px rgba(0,0,0,0.14), inset 3px 3px 8px rgba(255,255,255,0.4) !important; }
.fg-btn-ghost { background: #fef3c7 !important; color: #7c2d12 !important; }
.fg-badge { background: #fde68a !important; color: #7c2d12 !important; }
`,
  },
  editorial: {
    name: 'Editorial Serif',
    swatch: 'linear-gradient(135deg,#faf7f2,#7f1d1d)',
    css: `
html, body { background: #faf7f2 !important; color: #1c1917 !important; font-family: Georgia, 'Times New Roman', serif !important; }
.fg-nav, .fg-footer { border-color: #d6cfc2 !important; background: #faf7f2 !important; }
.fg-card, .fg-faq-item { background: #ffffff !important; border: 1px solid #d6cfc2 !important; border-radius: 2px !important; box-shadow: none !important; }
.fg-input { background: #faf7f2 !important; border: 1px solid #a8a29e !important; border-radius: 2px !important; }
.fg-btn { background: #7f1d1d !important; border-color: #7f1d1d !important; color: #faf7f2 !important; border-radius: 2px !important; font-family: system-ui, sans-serif !important; }
.fg-btn-ghost { background: transparent !important; color: #7f1d1d !important; border-color: #7f1d1d !important; }
.fg-badge { background: #7f1d1d !important; color: #fef3c7 !important; border-radius: 2px !important; font-family: system-ui, sans-serif !important; }
`,
  },
  'bento-dark': {
    name: 'Bento Dark SaaS',
    swatch: 'linear-gradient(135deg,#18181b,#818cf8)',
    css: `
html, body { background: #09090b !important; color: #f4f4f5 !important; }
.fg-nav, .fg-footer { background: #09090b !important; border-color: #27272a !important; }
.fg-card, .fg-faq-item { background: linear-gradient(180deg, #18181b 0%, #111114 100%) !important; border: 1px solid #27272a !important; border-radius: 16px !important; box-shadow: 0 4px 24px rgba(0,0,0,0.45) !important; color: #f4f4f5 !important; }
.fg-input { background: #18181b !important; border: 1px solid #3f3f46 !important; color: #f4f4f5 !important; border-radius: 10px !important; }
.fg-btn { background: #6366f1 !important; border-color: #6366f1 !important; color: #ffffff !important; border-radius: 10px !important; }
.fg-btn-ghost { background: #18181b !important; border-color: #27272a !important; color: #e4e4e7 !important; }
.fg-badge { background: rgba(99,102,241,0.18) !important; border: 1px solid rgba(129,140,248,0.45) !important; color: #c7d2fe !important; }
`,
  },
  christmas: {
    name: 'Festive Xmas',
    swatch: 'linear-gradient(135deg,#0f291e,#dc2626)',
    css: `
html, body { background: linear-gradient(180deg, #0b1f16 0%, #132e21 100%) fixed !important; color: #fefce8 !important; }
.fg-nav, .fg-footer { background: rgba(11,31,22,0.92) !important; border-color: #dc2626 !important; border-width: 2px !important; }
.fg-card, .fg-faq-item { background: #143627 !important; border: 2px solid #f59e0b !important; border-radius: 14px !important; box-shadow: 0 8px 24px rgba(0,0,0,0.35) !important; color: #fefce8 !important; }
.fg-input { background: #0c2218 !important; border: 1.5px solid #f59e0b !important; color: #fefce8 !important; border-radius: 10px !important; }
.fg-btn { background: #dc2626 !important; border-color: #fbbf24 !important; color: #ffffff !important; border-radius: 10px !important; }
.fg-btn-ghost { background: transparent !important; border-color: #fbbf24 !important; color: #fde68a !important; }
.fg-badge { background: #dc2626 !important; border: 1px solid #fbbf24 !important; color: #fefce8 !important; }
`,
  },
};

const PLACEHOLDER_SVG_IMG = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450"><rect width="800" height="450" fill="#18181b"/><rect x="24" y="24" width="752" height="402" fill="none" stroke="#FFB800" stroke-width="4" stroke-dasharray="14 10"/><text x="400" y="220" text-anchor="middle" fill="#FFB800" font-family="monospace" font-size="28" font-weight="bold">FORGERY MEDIA BLOCK</text><text x="400" y="260" text-anchor="middle" fill="#a1a1aa" font-family="monospace" font-size="16">Paste URL or upload image in right panel</text></svg>');

const FORGERY_BLOCKS = [
  {
    id: 'navbar',
    cat: 'LAYOUT',
    name: 'Navbar Header',
    desc: 'Brand logo, navigation links & action button',
    html: `<header class="fg-nav"><a href="#" class="fg-brand">BRAND STUDIO</a><nav class="fg-nav-links"><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a><a href="#contact" class="fg-btn">Get Started</a></nav></header>`,
  },
  {
    id: 'hero',
    cat: 'LAYOUT',
    name: 'Hero Banner',
    desc: 'Badge, big headline, subcopy & dual buttons',
    html: `<section class="fg-wrap"><div class="fg-hero"><span class="fg-badge">NEW RELEASE</span><h1>Build clean websites faster without friction.</h1><p>Click any text or block right on this canvas to customize colors, typography, layout, and design themes in seconds.</p><div class="fg-actions"><a href="#contact" class="fg-btn">Launch Project</a><a href="#features" class="fg-btn fg-btn-ghost">See Features</a></div></div></section>`,
  },
  {
    id: 'features3',
    cat: 'SECTIONS',
    name: '3-Col Feature Grid',
    desc: 'Responsive 3-card feature showcase',
    html: `<section id="features" class="fg-wrap"><div class="fg-grid-3"><article class="fg-card"><span class="fg-badge">01</span><h3>Drag &amp; Edit Live</h3><p>Drop HTML files or prebuilt blocks and inspect every padding, shadow, and font live.</p></article><article class="fg-card"><span class="fg-badge">02</span><h3>1-Click Themes</h3><p>Swap effortlessly between Brutalism, Glassmorphism, Neumorphism, Cyberpunk, or Minimal.</p></article><article class="fg-card"><span class="fg-badge">03</span><h3>Instant Hosting</h3><p>Download clean standalone HTML/ZIP or publish directly to Cloudflare Edge.</p></article></div></section>`,
  },
  {
    id: 'split2',
    cat: 'SECTIONS',
    name: 'Split Showcase',
    desc: 'Two-column copy and visual image showcase',
    html: `<section class="fg-wrap"><div class="fg-grid-2"><div><span class="fg-badge">WORKFLOW</span><h2 style="font-size:1.9rem;margin:12px 0;">Crafted visually, exported cleanly.</h2><p style="opacity:0.86;margin-bottom:18px;">Every block updates standard HTML &amp; CSS directly so there is zero vendor lock-in when you export.</p><a href="#contact" class="fg-btn">Explore More</a></div><div><img src="${PLACEHOLDER_SVG_IMG}" alt="Showcase visual" class="fg-card" style="padding:0;" /></div></div></section>`,
  },
  {
    id: 'bento',
    cat: 'SECTIONS',
    name: 'Bento Grid',
    desc: 'Wide hero tile paired with compact stat cards',
    html: `<section class="fg-wrap"><div class="fg-bento"><article class="fg-card fg-bento-wide"><span class="fg-badge">CORE ENGINE</span><h3>Everything unified in one clean layout</h3><p>Highlight flagship product value in the wide tile while supporting stats stay crisp on the side.</p></article><article class="fg-card"><span class="fg-badge">SPEED</span><div class="fg-price">&lt; 50ms</div><p>Edge load latency worldwide</p></article><article class="fg-card"><span class="fg-badge">UPTIME</span><div class="fg-price">99.9%</div><p>Zero external build bloat</p></article></div></section>`,
  },
  {
    id: 'pricing',
    cat: 'SECTIONS',
    name: '3-Tier Pricing',
    desc: 'Starter, Pro & Team cards with feature lists',
    html: `<section id="pricing" class="fg-wrap"><div class="fg-grid-3"><div class="fg-card"><span class="fg-badge">STARTER</span><div class="fg-price">$0</div><ul class="fg-list"><li>✓ Core page builder</li><li>✓ 10 theme presets</li><li>✓ HTML/ZIP export</li></ul><a href="#contact" class="fg-btn fg-btn-ghost" style="width:100%;">Start Free</a></div><div class="fg-card"><span class="fg-badge">PRO ★</span><div class="fg-price">$9/mo</div><ul class="fg-list"><li>✓ Custom domains</li><li>✓ White-label footer removal</li><li>✓ Built-in form database</li></ul><a href="#contact" class="fg-btn" style="width:100%;">Choose Pro</a></div><div class="fg-card"><span class="fg-badge">TEAM</span><div class="fg-price">$29/mo</div><ul class="fg-list"><li>✓ 10 team seats</li><li>✓ Shared templates</li><li>✓ Priority support</li></ul><a href="#contact" class="fg-btn fg-btn-ghost" style="width:100%;">Contact Us</a></div></div></section>`,
  },
  {
    id: 'testimonials',
    cat: 'SECTIONS',
    name: 'Testimonials',
    desc: 'Customer social proof quote cards',
    html: `<section class="fg-wrap"><div class="fg-grid-2"><blockquote class="fg-card" style="margin:0;"><p style="font-size:1rem;margin-bottom:12px;">"Dropped our client landing HTML straight in, flipped the theme to Glassmorphism, and shipped in ten minutes."</p><footer style="font-weight:800;font-size:0.85rem;">— A. Mehta, Product Designer</footer></blockquote><blockquote class="fg-card" style="margin:0;"><p style="font-size:1rem;margin-bottom:12px;">"Way simpler than fighting bloated page builders. Clean CSS and mobile-ready out of the box."</p><footer style="font-weight:800;font-size:0.85rem;">— R. Sharma, Indie Founder</footer></blockquote></div></section>`,
  },
  {
    id: 'faq',
    cat: 'SECTIONS',
    name: 'FAQ Accordion',
    desc: 'Native expandable question/answer items',
    html: `<section class="fg-wrap" style="max-width:780px;"><h2 style="font-size:1.7rem;margin:0 0 16px;">Frequently Asked Questions</h2><div style="display:flex;flex-direction:column;gap:10px;"><details class="fg-faq-item" open><summary>Can I edit my own existing HTML file?</summary><p style="margin:8px 0 0;opacity:0.85;">Yes — drop any .html file onto Forgery, tweak text or colors, apply a new theme, and download it back.</p></details><details class="fg-faq-item"><summary>Do exported pages work anywhere?</summary><p style="margin:8px 0 0;opacity:0.85;">Every export is standard HTML5 &amp; CSS you can host on Cloudflare, GitHub Pages, or any static server.</p></details></div></section>`,
  },
  {
    id: 'form',
    cat: 'FORMS',
    name: 'Contact / Lead Form',
    desc: 'Name, email, message inputs + submit button',
    html: `<section id="contact" class="fg-wrap"><div class="fg-card" style="max-width:560px;margin:0 auto;"><span class="fg-badge">GET IN TOUCH</span><h2 style="margin:10px 0 14px;">Send us a message</h2><form class="fg-form" onsubmit="event.preventDefault();this.querySelector('[data-msg]').textContent='Thanks! Form preview submitted cleanly.';"><input class="fg-input" type="text" placeholder="Your name" required /><input class="fg-input" type="email" placeholder="you@example.com" required /><textarea class="fg-input" rows="3" placeholder="Tell us about your project..." required></textarea><button type="submit" class="fg-btn">Send Message</button><div data-msg style="font-size:0.85rem;font-weight:700;"></div></form></div></section>`,
  },
  {
    id: 'newsletter',
    cat: 'FORMS',
    name: 'Newsletter Bar',
    desc: 'Compact email capture card',
    html: `<section class="fg-wrap"><div class="fg-card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;"><div><h3 style="margin:0 0 4px;">Stay in the loop</h3><p>Monthly product updates — zero spam.</p></div><form style="display:flex;gap:8px;flex-wrap:wrap;" onsubmit="event.preventDefault();this.querySelector('button').textContent='Joined ✓';"><input class="fg-input" type="email" placeholder="Enter email..." required style="width:230px;" /><button type="submit" class="fg-btn">Subscribe</button></form></div></section>`,
  },
  {
    id: 'heading',
    cat: 'ELEMENTS',
    name: 'Heading',
    desc: 'Standalone editable display heading',
    html: `<div class="fg-wrap" style="padding-block:12px;"><h2 style="font-size:2rem;font-weight:900;margin:0;">Section Heading</h2></div>`,
  },
  {
    id: 'paragraph',
    cat: 'ELEMENTS',
    name: 'Paragraph',
    desc: 'Clean readable body copy block',
    html: `<div class="fg-wrap" style="padding-block:10px;"><p style="margin:0;font-size:1rem;max-width:65ch;">Write clear, compelling copy here. Double-click directly on the canvas or type in the inspector on the right.</p></div>`,
  },
  {
    id: 'button-group',
    cat: 'ELEMENTS',
    name: 'Button Group',
    desc: 'Primary and secondary action buttons',
    html: `<div class="fg-wrap" style="padding-block:12px;"><div class="fg-actions"><a href="#" class="fg-btn">Primary Action</a><a href="#" class="fg-btn fg-btn-ghost">Secondary</a></div></div>`,
  },
  {
    id: 'image-card',
    cat: 'ELEMENTS',
    name: 'Image Card',
    desc: 'Visual media block supporting custom upload',
    html: `<div class="fg-wrap" style="padding-block:12px;"><div class="fg-card" style="padding:10px;max-width:640px;margin:0 auto;"><img src="${PLACEHOLDER_SVG_IMG}" alt="Visual block" style="border-radius:8px;width:100%;" /></div></div>`,
  },
  {
    id: 'divider',
    cat: 'ELEMENTS',
    name: 'Divider / Spacer',
    desc: 'Clean horizontal separator rule',
    html: `<div class="fg-wrap" style="padding-block:12px;"><hr style="border:none;border-top:2px solid currentColor;opacity:0.2;" /></div>`,
  },
  {
    id: 'footer',
    cat: 'LAYOUT',
    name: 'Footer Bar',
    desc: 'Copyright, brand name & quick links',
    html: `<footer class="fg-footer"><strong>FORGED STUDIO · 2026</strong><div style="display:flex;gap:16px;"><a href="#features">Features</a><a href="#pricing">Pricing</a><a href="#contact">Contact</a></div></footer>`,
  },
];

const FORGERY_STARTER_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Forged Site — Tungston Forgery</title>
</head>
<body>
  ${FORGERY_BLOCKS[0].html}
  ${FORGERY_BLOCKS[1].html}
  ${FORGERY_BLOCKS[2].html}
  ${FORGERY_BLOCKS[8].html}
  ${FORGERY_BLOCKS[15].html}
</body>
</html>`;

const FORGERY_DRAFT_KEY = 'tungston:forgery_draft_v1';

const forgeryState = {
  initialized: false,
  mode: 'design', // 'design' | 'preview'
  viewport: 'desktop', // 'desktop' | 'mobile'
  theme: 'brutalism',
  baseCss: FORGERY_BASE_CSS,
  useBaseCss: true,
  preservedScripts: [],
  compiledTailwindCss: '',
  docTitle: 'Forged Site — Tungston Forgery',
  headExtras: '',
  lastDesignSnapshot: '',
  lastDesignBodyStyle: '',
  selectedNode: null,
  undoStack: [],
  redoStack: [],
  lastCoalesceKey: null,
  lastCoalesceAt: 0,
  dragBlockId: null,
  dropTargetNode: null,
  dropPosition: 'after', // 'before' | 'after'
};

function hasTailwindCdnScript() {
  return forgeryState.preservedScripts.some((s) => /tailwindcss/i.test(s));
}

function saveForgeryDraft() {
  try {
    const html = buildCompleteForgeryHtml(true);
    if (!html || html.length > 350000) return;
    localStorage.setItem(FORGERY_DRAFT_KEY, html);
  } catch (_) {}
}

let twCompileFrame = null;
let twCompileCleanup = null;
let twCompileSeq = 0;

function compileTailwindForDesignIframe(bodyHtml) {
  if (!hasTailwindCdnScript()) return;
  const seq = ++twCompileSeq;
  if (twCompileCleanup) { twCompileCleanup(); twCompileCleanup = null; }
  const twScript = forgeryState.preservedScripts.find((s) => /cdn\.tailwindcss\.com|tailwindcss/i.test(s)) || '<script src="https://cdn.tailwindcss.com"><\/script>';
  const cfgScripts = forgeryState.preservedScripts.filter((s) => /tailwind\.config/i.test(s)).join('\n');
  const f = document.createElement('iframe');
  f.setAttribute('sandbox', 'allow-scripts');
  f.style.cssText = 'position:fixed;width:0;height:0;opacity:0;pointer-events:none;border:0;';
  let timer = null;
  const cleanup = () => {
    window.removeEventListener('message', onMsg);
    if (timer) { clearTimeout(timer); timer = null; }
    try { f.remove(); } catch (_) {}
    if (twCompileFrame === f) twCompileFrame = null;
  };
  const onMsg = (ev) => {
    if (ev.source !== f.contentWindow || !ev.data || ev.data.__fgTwSeq !== seq) return;
    cleanup();
    const cssText = String(ev.data.css || '').replace(/<\/style/gi, '<\\/style');
    if (!cssText) return;
    forgeryState.compiledTailwindCss = cssText;
    const doc = getForgeryDoc();
    if (doc?.head && forgeryState.mode === 'design') {
      let el = doc.getElementById('tungston-forgery-tw-preview');
      if (!el) {
        el = doc.createElement('style');
        el.id = 'tungston-forgery-tw-preview';
        el.setAttribute('data-fg-ui', '1');
        doc.head.appendChild(el);
      }
      el.textContent = cssText;
    }
  };
  window.addEventListener('message', onMsg);
  timer = setTimeout(cleanup, 7000);
  twCompileCleanup = cleanup;
  const collector = `<script>(function(){function send(){try{var out=[];document.querySelectorAll('head style').forEach(function(s){if(s.textContent)out.push(s.textContent);});window.parent.postMessage({__fgTwSeq:${seq},css:out.join('\\n')},'*');}catch(_){}}window.addEventListener('load',function(){setTimeout(send,180);setTimeout(send,650);});})();<\/script>`;
  f.srcdoc = `<!DOCTYPE html><html><head>${twScript}${cfgScripts}${forgeryState.headExtras}</head><body>${bodyHtml}${collector}</body></html>`;
  document.body.appendChild(f);
  twCompileFrame = f;
}

function sanitizeForgeryHref(raw) {
  const s = String(raw || '').trim();
  if (!s) return '#';
  if (/^(?:https?:|mailto:|#|\/)/i.test(s)) return s;
  return '#';
}

function sanitizeForgeryImgSrc(raw) {
  const s = String(raw || '').trim();
  if (!s) return PLACEHOLDER_SVG_IMG;
  if (/^(?:https?:|data:image\/(?:png|jpeg|webp|gif|svg\+xml)[;,]|\/|\.\/)/i.test(s)) return s;
  return PLACEHOLDER_SVG_IMG;
}

function rgbToHex(rgb) {
  if (!rgb || rgb === 'transparent' || rgb === 'rgba(0, 0, 0, 0)') return '';
  if (rgb.startsWith('#')) return rgb.length === 7 ? rgb : '';
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return '';
  return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

function initForgeryStudio(forceHtml = null) {
  if (!forgeryState.initialized) {
    forgeryState.initialized = true;
    renderForgeryPalette();
    renderForgeryThemeGrid();
    bindForgeryDropzone();
  }
  if (typeof forceHtml === 'string' && forceHtml.trim()) {
    loadHtmlIntoForgery(forceHtml, 'Loaded HTML');
  } else if (forgeryState.mode === 'design' && !getForgeryBodyHtml()) {
    let draftHtml = null;
    try { draftHtml = localStorage.getItem(FORGERY_DRAFT_KEY); } catch (_) {}
    loadHtmlIntoForgery(draftHtml && draftHtml.trim().length > 30 ? draftHtml : FORGERY_STARTER_HTML, null, false, draftHtml && draftHtml.trim().length > 30 ? null : 'brutalism');
  }
}

function getForgeryDoc() {
  const iframe = document.getElementById('forgery-canvas');
  try {
    return iframe?.contentDocument || null;
  } catch (_) {
    return null;
  }
}

function getForgeryBodyHtml() {
  const doc = getForgeryDoc();
  if (!doc?.body) return '';
  const clone = doc.body.cloneNode(true);
  clone.querySelectorAll('[data-fg-ui]').forEach((el) => el.remove());
  clone.querySelectorAll('*').forEach((el) => {
    el.removeAttribute('data-fg-sel');
    el.removeAttribute('data-fg-hover');
    el.removeAttribute('contenteditable');
  });
  return clone.innerHTML.trim();
}

function buildThemeStyleTagHtml(themeId) {
  const t = FORGERY_THEMES[themeId];
  const baseTag = forgeryState.baseCss && (forgeryState.useBaseCss || themeId !== 'original')
    ? `<style id="tungston-forgery-base">\n${forgeryState.baseCss}\n</style>`
    : '';
  const themeTag = t && t.css ? `\n<style id="tungston-forgery-theme" data-fg-theme="${themeId}">\n${t.css}\n</style>` : '';
  return `${baseTag}${themeTag}`;
}

function buildCompleteForgeryHtml(forPreviewOrExport = true) {
  const doc = getForgeryDoc();
  let bodyContent = '';
  let pageCssExtras = '';
  let bodyAttrs = '';

  if (doc?.body) {
    const bodyClone = doc.body.cloneNode(true);
    bodyClone.querySelectorAll('[data-fg-ui]').forEach((el) => el.remove());
    bodyClone.querySelectorAll('*').forEach((el) => {
      el.removeAttribute('data-fg-sel');
      el.removeAttribute('data-fg-hover');
      if (el.getAttribute('contenteditable') === 'true') el.removeAttribute('contenteditable');
    });
    bodyContent = bodyClone.innerHTML.trim();
    if (doc.body.getAttribute('style')) {
      bodyAttrs = ` style="${doc.body.getAttribute('style').replace(/"/g, '&quot;')}"`;
    }
    const pageOverride = doc.getElementById('tungston-forgery-page-css');
    if (pageOverride) {
      pageCssExtras = `\n<style id="tungston-forgery-page-css">${pageOverride.textContent}</style>`;
    }
  } else if (forgeryState.lastDesignSnapshot) {
    bodyContent = forgeryState.lastDesignSnapshot;
    if (forgeryState.lastDesignBodyStyle) {
      bodyAttrs = ` style="${forgeryState.lastDesignBodyStyle.replace(/"/g, '&quot;')}"`;
    }
  }

  const head = [
    '<meta charset="UTF-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    `<title>${forgeryState.docTitle.replace(/</g, '&lt;')}</title>`,
    forgeryState.headExtras,
    buildThemeStyleTagHtml(forgeryState.theme),
    pageCssExtras,
  ]
    .filter(Boolean)
    .join('\n  ');

  const scripts = forPreviewOrExport && forgeryState.preservedScripts.length
    ? '\n  ' + forgeryState.preservedScripts.join('\n  ')
    : '';

  const designUiStyle = !forPreviewOrExport
    ? `\n<style data-fg-ui="1">
  [data-fg-hover] { outline: 2px dashed #3b82f6 !important; outline-offset: -2px !important; }
  [data-fg-sel] { outline: 2.5px solid #FFB800 !important; outline-offset: -2px !important; }
  [data-fg-drop-target="before"] { box-shadow: inset 0 4px 0 #10B981 !important; }
  [data-fg-drop-target="after"] { box-shadow: inset 0 -4px 0 #10B981 !important; }
  * { cursor: pointer; }
  [contenteditable="true"] { cursor: text !important; background: rgba(255,184,0,0.08) !important; }
</style>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  ${head}${designUiStyle}
</head>
<body${bodyAttrs}>
${bodyContent}${scripts}
</body>
</html>`;
}

function extractBodyAndHeadFromHtml(rawHtml) {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(String(rawHtml || ''), 'text/html');

  // Preserve original scripts and attributes (type="module", JSON-LD, defer, etc.) cleanly
  const preservedScripts = [];
  parsed.querySelectorAll('script').forEach((s) => {
    const attrs = [...s.attributes]
      .map((a) => ` ${a.name}="${String(a.value).replace(/"/g, '&quot;')}"`)
      .join('');
    const inline = s.textContent || '';
    if (s.getAttribute('src') || inline.trim()) {
      preservedScripts.push(`<script${attrs}>${inline}<\/script>`);
    }
    s.remove();
  });

  // Remove any previously injected Forgery helper styles so imports cleanly re-hydrate
  let detectedTheme = 'original';
  const existingTheme = parsed.getElementById('tungston-forgery-theme');
  if (existingTheme) {
    detectedTheme = existingTheme.dataset.fgTheme || 'brutalism';
    existingTheme.remove();
  }
  const hasBase = Boolean(parsed.getElementById('tungston-forgery-base'));
  parsed.getElementById('tungston-forgery-base')?.remove();

  // Keep user stylesheets/links/google fonts cleanly
  const headNodes = [];
  parsed.head?.querySelectorAll('style, link[rel="stylesheet"]').forEach((node) => {
    if (node.id === 'tungston-forgery-page-css') return;
    headNodes.push(node.outerHTML);
  });

  // Sanitize base-tag hijacks cleanly on import
  parsed.querySelectorAll('base').forEach((b) => b.remove());

  const title = parsed.title?.trim() || 'Forged Site';
  const bodyHtml = parsed.body?.innerHTML?.trim() || '';
  const bodyStyle = parsed.body?.getAttribute('style') || '';

  return { title, bodyHtml, bodyStyle, headExtras: headNodes.join('\n  '), preservedScripts, detectedTheme, hasBase };
}

function loadHtmlIntoForgery(rawHtml, toastLabel = null, pushUndo = true, overrideTheme = null) {
  const info = extractBodyAndHeadFromHtml(rawHtml);
  forgeryState.docTitle = info.title;
  forgeryState.headExtras = info.headExtras;
  forgeryState.preservedScripts = info.preservedScripts;
  forgeryState.compiledTailwindCss = '';
  // For imported third-party HTML files that didn't use Forgery's classes, keep their original styling intact by default
  forgeryState.theme = overrideTheme && FORGERY_THEMES[overrideTheme]
    ? overrideTheme
    : info.detectedTheme !== 'original' ? info.detectedTheme : info.hasBase ? 'brutalism' : 'original';
  forgeryState.useBaseCss = Boolean(info.hasBase || forgeryState.theme !== 'original');
  forgeryState.baseCss = FORGERY_BASE_CSS;
  forgeryState.selectedNode = null;

  if (pushUndo && (getForgeryBodyHtml() || forgeryState.lastDesignSnapshot)) pushForgeryHistory();
  forgeryState.mode = 'design';
  updateForgeryModeButtons();
  mountDesignIframe(info.bodyHtml, info.bodyStyle, () => saveForgeryDraft());
  updateForgeryThemeCards();
  if (toastLabel && typeof showToast === 'function') showToast(`${toastLabel} ready in FORGERY`);
}

function mountDesignIframe(bodyHtml, bodyStyle = '', onReady = null) {
  const old = document.getElementById('forgery-canvas');
  if (!old) return;
  const fresh = old.cloneNode(false);
  fresh.setAttribute('sandbox', 'allow-same-origin');
  const styleAttr = bodyStyle ? ` style="${bodyStyle.replace(/"/g, '&quot;')}"` : '';
  const twFallback = hasTailwindCdnScript()
    ? `\n  <link data-fg-ui="1" rel="stylesheet" href="https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css" />` +
      (forgeryState.compiledTailwindCss ? `\n  <style id="tungston-forgery-tw-preview" data-fg-ui="1">${forgeryState.compiledTailwindCss}</style>` : '')
    : '';
  const designHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${forgeryState.docTitle.replace(/</g, '&lt;')}</title>
  ${forgeryState.headExtras}${twFallback}
  ${buildThemeStyleTagHtml(forgeryState.theme)}
  <style data-fg-ui="1">
    [data-fg-hover] { outline: 2px dashed #3b82f6 !important; outline-offset: -2px !important; }
    [data-fg-sel] { outline: 2.5px solid #FFB800 !important; outline-offset: -2px !important; }
    [data-fg-drop-target="before"] { box-shadow: inset 0 4px 0 #10B981 !important; }
    [data-fg-drop-target="after"] { box-shadow: inset 0 -4px 0 #10B981 !important; }
    body * { cursor: pointer; }
    [contenteditable="true"] { cursor: text !important; background: rgba(255,184,0,0.08) !important; }
  </style>
</head>
<body${styleAttr}>
${bodyHtml}
</body>
</html>`;

  fresh.onload = () => {
    wireForgeryCanvasInteractions();
    renderForgeryLayers();
    syncForgeryInspector();
    if (hasTailwindCdnScript() && !forgeryState.compiledTailwindCss) {
      compileTailwindForDesignIframe(bodyHtml);
    }
    if (typeof onReady === 'function') onReady();
  };
  fresh.srcdoc = designHtml;
  old.replaceWith(fresh);
}

const FORGERY_PREVIEW_NAV_GUARD = `<script data-fg-ui="1">window.tailwind=window.tailwind||{};(function(){var SELF_RE=/^https?:\\/\\/(?:tungston\\.pages\\.dev|[a-z0-9-]+\\.tungston\\.pages\\.dev|tungston\\.saisaran-llt723\\.workers\\.dev|tungston-hazel\\.vercel\\.app|localhost(?::\\d+)?|127\\.0\\.0\\.1(?::\\d+)?)(?:\\/|$|\\?|#)/i;function notify(h){try{window.parent.postMessage({__tungston_preview_nav:String(h||'/').slice(0,120)},'*');}catch(_){}}document.addEventListener('click',function(e){if(e.defaultPrevented)return;var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var raw=(a.getAttribute('href')||'').trim();if(!raw)return;if(raw.charAt(0)==='#'){e.preventDefault();if(raw==='#'||raw==='#top'){window.scrollTo({top:0,behavior:'smooth'});return;}var id=raw.slice(1);var tgt=document.getElementById(id)||document.getElementsByName(id)[0];if(tgt)tgt.scrollIntoView({behavior:'smooth'});return;}if(/^(?:mailto:|tel:|sms:|blob:|data:)/i.test(raw)||a.hasAttribute('download'))return;if(/^https?:\\/\\//i.test(raw)&&!SELF_RE.test(raw)){a.target='_blank';a.rel='noopener noreferrer';return;}e.preventDefault();if(raw==='/'||raw==='./'||raw==='index.html'||raw==='/index.html')window.scrollTo({top:0,behavior:'smooth'});notify(raw);});document.addEventListener('submit',function(e){if(e.defaultPrevented)return;var f=e.target;if(!f||f.tagName!=='FORM')return;var act=(f.getAttribute('action')||'').trim();if(!act||act.charAt(0)==='/'||!/^https?:\\/\\//i.test(act)||SELF_RE.test(act)){e.preventDefault();notify('form submit');}});})();<\/script>`;

function injectForgeryPreviewGuard(htmlCode) {
  const clean = String(htmlCode || '').replace(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '');
  if (/<head\b[^>]*>/i.test(clean)) return clean.replace(/<head\b[^>]*>/i, (m) => m + FORGERY_PREVIEW_NAV_GUARD);
  return FORGERY_PREVIEW_NAV_GUARD + clean;
}

function setForgeryMode(mode, onReady = null) {
  const next = mode === 'preview' ? 'preview' : 'design';
  if (next === forgeryState.mode) {
    if (next === 'design' && typeof onReady === 'function') onReady();
    return;
  }
  if (next === 'preview') {
    forgeryState.lastDesignSnapshot = getForgeryBodyHtml();
    forgeryState.lastDesignBodyStyle = getForgeryDoc()?.body?.getAttribute('style') || '';
    const fullHtml = buildCompleteForgeryHtml(true);
    const old = document.getElementById('forgery-canvas');
    if (old) {
      const fresh = old.cloneNode(false);
      fresh.setAttribute('sandbox', 'allow-scripts allow-forms allow-downloads allow-popups allow-popups-to-escape-sandbox');
      fresh.srcdoc = injectForgeryPreviewGuard(fullHtml);
      old.replaceWith(fresh);
    }
    forgeryState.mode = 'preview';
  } else {
    forgeryState.mode = 'design';
    mountDesignIframe(forgeryState.lastDesignSnapshot || '', forgeryState.lastDesignBodyStyle || '', onReady);
  }
  updateForgeryModeButtons();
}

function updateForgeryModeButtons() {
  document.getElementById('fg-mode-design')?.classList.toggle('active', forgeryState.mode === 'design');
  document.getElementById('fg-mode-preview')?.classList.toggle('active', forgeryState.mode === 'preview');
}

function setForgeryViewport(vp) {
  forgeryState.viewport = vp === 'mobile' ? 'mobile' : 'desktop';
  document.getElementById('fg-vp-desktop')?.classList.toggle('active', forgeryState.viewport === 'desktop');
  document.getElementById('fg-vp-mobile')?.classList.toggle('active', forgeryState.viewport === 'mobile');
  const frame = document.getElementById('forgery-canvas');
  if (frame) frame.classList.toggle('is-mobile', forgeryState.viewport === 'mobile');
}

function wireForgeryCanvasInteractions() {
  const doc = getForgeryDoc();
  if (!doc || !doc.body) return;

  doc.addEventListener('mouseover', (e) => {
    if (forgeryState.mode !== 'design') return;
    const t = e.target;
    if (!t || t === doc.body || t === doc.documentElement) return;
    doc.querySelectorAll('[data-fg-hover]').forEach((el) => el.removeAttribute('data-fg-hover'));
    t.setAttribute('data-fg-hover', '1');
  });

  doc.addEventListener('mouseout', () => {
    doc.querySelectorAll('[data-fg-hover]').forEach((el) => el.removeAttribute('data-fg-hover'));
  });

  doc.addEventListener('click', (e) => {
    if (forgeryState.mode !== 'design') return;
    const t = e.target;
    if (t && t.closest('a, button[type="submit"], form')) {
      e.preventDefault();
    }
    if (!t || t === doc.documentElement) return;
    selectForgeryElement(t === doc.body ? null : t);
  });

  doc.addEventListener('dblclick', (e) => {
    if (forgeryState.mode !== 'design') return;
    const t = e.target;
    if (!t || t === doc.body || ['IMG', 'HR', 'INPUT', 'SELECT', 'TEXTAREA', 'SVG', 'PATH'].includes(t.tagName)) return;
    const inlineTags = new Set(['SPAN', 'B', 'I', 'STRONG', 'EM', 'A', 'CODE', 'SMALL', 'BR', 'U', 'MARK']);
    const hasBlockChildren = [...t.children].some((c) => !inlineTags.has(c.tagName));
    if (hasBlockChildren) return;
    e.preventDefault();
    selectForgeryElement(t);
    const beforeHtml = t.innerHTML;
    t.setAttribute('contenteditable', 'true');
    t.focus();
    let cancelled = false;
    const finish = () => {
      t.removeAttribute('contenteditable');
      t.removeEventListener('blur', finish);
      t.removeEventListener('keydown', onKey);
      if (cancelled) {
        t.innerHTML = beforeHtml;
      } else if (t.innerHTML !== beforeHtml) {
        pushForgeryHistory();
        saveForgeryDraft();
      }
      syncForgeryInspector();
      renderForgeryLayers();
    };
    const onKey = (ke) => {
      if (ke.key === 'Escape') {
        ke.preventDefault();
        cancelled = true;
        t.blur();
      } else if (ke.key === 'Enter' && !ke.shiftKey && !['P', 'BLOCKQUOTE', 'DIV', 'LI'].includes(t.tagName)) {
        ke.preventDefault();
        t.blur();
      }
    };
    t.addEventListener('blur', finish);
    t.addEventListener('keydown', onKey);
  });

  // Allow dropping Palette Blocks inside iframe
  doc.addEventListener('dragover', (e) => {
    if (!forgeryState.dragBlockId) return;
    e.preventDefault();
    const el = doc.elementFromPoint(e.clientX, e.clientY);
    clearForgeryDropMarkers(doc);
    const target = resolveForgeryTopBlock(doc, el);
    if (target) {
      const rect = target.getBoundingClientRect();
      const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      target.setAttribute('data-fg-drop-target', pos);
      forgeryState.dropTargetNode = target;
      forgeryState.dropPosition = pos;
    } else {
      forgeryState.dropTargetNode = null;
    }
  });

  doc.addEventListener('drop', (e) => {
    if (!forgeryState.dragBlockId) return;
    e.preventDefault();
    const blockId = forgeryState.dragBlockId;
    const refNode = forgeryState.dropTargetNode;
    const pos = forgeryState.dropPosition;
    forgeryState.dragBlockId = null;
    clearForgeryDropMarkers(doc);
    insertForgeryBlock(blockId, refNode, pos);
  });
}

function clearForgeryDropMarkers(doc) {
  (doc || getForgeryDoc())?.querySelectorAll('[data-fg-drop-target]').forEach((el) => el.removeAttribute('data-fg-drop-target'));
}

function resolveForgeryTopBlock(doc, el) {
  if (!doc?.body || !el || el === doc.body || el === doc.documentElement) return null;
  let cur = el;
  while (cur.parentElement && cur.parentElement !== doc.body) {
    if (['SECTION', 'HEADER', 'FOOTER', 'NAV', 'MAIN', 'ARTICLE'].includes(cur.tagName)) return cur;
    cur = cur.parentElement;
  }
  return cur;
}

function selectForgeryElement(el) {
  const doc = getForgeryDoc();
  doc?.querySelectorAll('[data-fg-sel]').forEach((n) => n.removeAttribute('data-fg-sel'));
  forgeryState.selectedNode = el || null;
  if (el && doc?.body.contains(el)) {
    el.setAttribute('data-fg-sel', '1');
  }
  syncForgeryInspector();
  renderForgeryLayers();
}

function insertForgeryBlock(blockId, refNode = null, pos = 'after') {
  if (forgeryState.mode !== 'design') {
    return setForgeryMode('design', () => insertForgeryBlock(blockId, null, pos));
  }
  const block = FORGERY_BLOCKS.find((b) => b.id === blockId);
  const doc = getForgeryDoc();
  if (!block || !doc?.body) return;

  pushForgeryHistory();
  forgeryState.useBaseCss = true;
  const tpl = doc.createElement('template');
  tpl.innerHTML = block.html.trim();
  const inserted = tpl.content.firstElementChild;
  if (!inserted) return;

  const anchor = refNode && doc.body.contains(refNode) ? refNode : forgeryState.selectedNode && doc.body.contains(forgeryState.selectedNode) ? resolveForgeryTopBlock(doc, forgeryState.selectedNode) : null;
  if (anchor && anchor.parentElement) {
    if (pos === 'before') anchor.parentElement.insertBefore(inserted, anchor);
    else anchor.parentElement.insertBefore(inserted, anchor.nextSibling);
  } else {
    doc.body.appendChild(inserted);
  }

  selectForgeryElement(inserted);
  inserted.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (window.innerWidth < 1024) setMobileForgeryTab('canvas');
  saveForgeryDraft();
  if (typeof showToast === 'function') showToast(`Added ${block.name}`);
}

function captureForgerySnapshot() {
  const doc = getForgeryDoc();
  const html = forgeryState.mode === 'preview' ? forgeryState.lastDesignSnapshot : getForgeryBodyHtml();
  if (!html) return null;
  const bodyStyle = forgeryState.mode === 'preview' ? forgeryState.lastDesignBodyStyle : (doc?.body?.getAttribute('style') || '');
  const pageCss = doc?.getElementById('tungston-forgery-page-css')?.textContent || '';
  return JSON.stringify({
    html,
    bodyStyle,
    theme: forgeryState.theme,
    useBaseCss: forgeryState.useBaseCss,
    title: forgeryState.docTitle,
    headExtras: forgeryState.headExtras,
    preservedScripts: forgeryState.preservedScripts,
    pageCss,
  });
}

function restoreForgerySnapshot(snapJson) {
  const snap = JSON.parse(snapJson);
  forgeryState.theme = snap.theme;
  forgeryState.useBaseCss = snap.useBaseCss !== undefined ? Boolean(snap.useBaseCss) : true;
  forgeryState.docTitle = snap.title;
  if (snap.headExtras !== undefined) forgeryState.headExtras = snap.headExtras;
  if (Array.isArray(snap.preservedScripts)) forgeryState.preservedScripts = snap.preservedScripts;
  forgeryState.selectedNode = null;
  forgeryState.mode = 'design';
  updateForgeryModeButtons();
  mountDesignIframe(snap.html, snap.bodyStyle, () => {
    const doc = getForgeryDoc();
    if (doc && snap.pageCss) {
      let s = doc.getElementById('tungston-forgery-page-css');
      if (!s) {
        s = doc.createElement('style');
        s.id = 'tungston-forgery-page-css';
        doc.head?.appendChild(s);
      }
      s.textContent = snap.pageCss;
    }
    saveForgeryDraft();
  });
  updateForgeryThemeCards();
}

function pushForgeryHistory(coalesceKey = null) {
  const now = Date.now();
  if (coalesceKey && forgeryState.lastCoalesceKey === coalesceKey && now - forgeryState.lastCoalesceAt < 1200) {
    forgeryState.lastCoalesceAt = now;
    return;
  }
  const snap = captureForgerySnapshot();
  if (!snap) return;
  if (forgeryState.undoStack[forgeryState.undoStack.length - 1] === snap) return;
  forgeryState.undoStack.push(snap);
  if (forgeryState.undoStack.length > 25) forgeryState.undoStack.shift();
  forgeryState.redoStack = [];
  forgeryState.lastCoalesceKey = coalesceKey;
  forgeryState.lastCoalesceAt = coalesceKey ? now : 0;
}

function undoForgery() {
  if (!forgeryState.undoStack.length) return showToast('Nothing to undo');
  const curSnap = captureForgerySnapshot();
  if (curSnap) forgeryState.redoStack.push(curSnap);
  forgeryState.lastCoalesceKey = null;
  restoreForgerySnapshot(forgeryState.undoStack.pop());
}

function redoForgery() {
  if (!forgeryState.redoStack.length) return showToast('Nothing to redo');
  const curSnap = captureForgerySnapshot();
  if (curSnap) {
    forgeryState.undoStack.push(curSnap);
    if (forgeryState.undoStack.length > 25) forgeryState.undoStack.shift();
  }
  forgeryState.lastCoalesceKey = null;
  restoreForgerySnapshot(forgeryState.redoStack.pop());
}

function applyForgeryTheme(themeId) {
  if (!FORGERY_THEMES[themeId]) return;
  if (forgeryState.mode !== 'design') {
    const curSnap = captureForgerySnapshot();
    if (curSnap) {
      forgeryState.undoStack.push(curSnap);
      if (forgeryState.undoStack.length > 25) forgeryState.undoStack.shift();
      forgeryState.redoStack = [];
    }
    forgeryState.theme = themeId;
    if (themeId !== 'original') forgeryState.useBaseCss = true;
    setForgeryMode('design', saveForgeryDraft);
    updateForgeryThemeCards();
    if (typeof showToast === 'function') showToast(`Theme: ${FORGERY_THEMES[themeId].name}`);
    return;
  }
  pushForgeryHistory();
  forgeryState.theme = themeId;
  if (themeId !== 'original') forgeryState.useBaseCss = true;
  const doc = getForgeryDoc();
  if (doc?.head) {
    doc.getElementById('tungston-forgery-theme')?.remove();
    const css = FORGERY_THEMES[themeId].css;
    if (css) {
      const style = doc.createElement('style');
      style.id = 'tungston-forgery-theme';
      style.dataset.fgTheme = themeId;
      style.textContent = css;
      doc.head.appendChild(style);
    }
  }
  updateForgeryThemeCards();
  saveForgeryDraft();
  if (typeof showToast === 'function') showToast(`Theme: ${FORGERY_THEMES[themeId].name}`);
}

function updateForgeryThemeCards() {
  document.querySelectorAll('.fg-theme-card[data-fg-theme]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.fgTheme === forgeryState.theme);
  });
  const topSel = document.getElementById('fg-top-theme-select');
  if (topSel && topSel.value !== forgeryState.theme) topSel.value = forgeryState.theme;
}

function syncForgeryInspector() {
  const sel = forgeryState.selectedNode;
  const emptyEl = document.getElementById('fg-inspector-empty');
  const formEl = document.getElementById('fg-inspector-controls');
  const tagBadge = document.getElementById('fg-sel-tag');
  const qIdle = document.getElementById('fg-q-idle');
  const qSel = document.getElementById('fg-q-sel');
  const qTag = document.getElementById('fg-q-tag');

  const titleEl = document.getElementById('fg-page-title');
  const bgPageEl = document.getElementById('fg-page-bg');
  if (titleEl) titleEl.value = forgeryState.docTitle || '';
  const doc = getForgeryDoc();
  if (bgPageEl && doc?.body) bgPageEl.value = rgbToHex(doc.defaultView?.getComputedStyle(doc.body).backgroundColor) || '#ffffff';

  if (!sel || !doc?.body.contains(sel)) {
    emptyEl?.classList.remove('hidden');
    formEl?.classList.add('hidden');
    qIdle?.classList.remove('hidden');
    qSel?.classList.add('hidden');
    qSel?.classList.remove('flex');
    if (tagBadge) tagBadge.textContent = 'Whole Page';
    return;
  }

  emptyEl?.classList.add('hidden');
  formEl?.classList.remove('hidden');
  qIdle?.classList.add('hidden');
  qSel?.classList.remove('hidden');
  qSel?.classList.add('flex');
  const tagLabel = `<${sel.tagName}>`;
  if (tagBadge) tagBadge.textContent = tagLabel;
  if (qTag) qTag.textContent = tagLabel;

  const cs = doc.defaultView?.getComputedStyle(sel);
  const textGroup = document.getElementById('fg-text-group');
  const textInp = document.getElementById('fg-prop-text');
  const isTextEditable = sel.children.length === 0 && !['IMG', 'HR', 'INPUT'].includes(sel.tagName);
  if (textGroup && textInp) {
    textGroup.classList.toggle('hidden', !isTextEditable);
    if (isTextEditable) textInp.value = sel.textContent || '';
  }

  const hrefGroup = document.getElementById('fg-href-group');
  const hrefInp = document.getElementById('fg-prop-href');
  if (hrefGroup && hrefInp) {
    const isLink = sel.tagName === 'A';
    hrefGroup.classList.toggle('hidden', !isLink);
    if (isLink) hrefInp.value = sel.getAttribute('href') || '';
  }

  const srcGroup = document.getElementById('fg-src-group');
  const srcInp = document.getElementById('fg-prop-src');
  if (srcGroup && srcInp) {
    const isImg = sel.tagName === 'IMG';
    srcGroup.classList.toggle('hidden', !isImg);
    if (isImg) srcInp.value = sel.getAttribute('src') || '';
  }

  const clsInp = document.getElementById('fg-prop-class');
  if (clsInp) clsInp.value = typeof sel.className === 'string' ? sel.className : (sel.getAttribute('class') || '');

  if (cs) {
    const colorInp = document.getElementById('fg-prop-color');
    const bgInp = document.getElementById('fg-prop-bg');
    const borderColInp = document.getElementById('fg-prop-border-col');
    const padInp = document.getElementById('fg-prop-pad');
    const radInp = document.getElementById('fg-prop-radius');
    const fsInp = document.getElementById('fg-prop-fontsize');
    const fwInp = document.getElementById('fg-prop-fontweight');
    const bwInp = document.getElementById('fg-prop-borderw');
    const alignInp = document.getElementById('fg-prop-align');

    const hexColor = rgbToHex(cs.color) || '#111827';
    const rawBgHex = rgbToHex(cs.backgroundColor);
    const hexBg = rawBgHex || '#ffffff';
    if (colorInp) colorInp.value = hexColor;
    if (bgInp) {
      bgInp.value = hexBg;
      bgInp.title = rawBgHex ? `Background: ${rawBgHex}` : 'Background: Transparent (pick a color to fill)';
    }
    const qColor = document.getElementById('fg-q-color');
    const qBg = document.getElementById('fg-q-bg');
    if (qColor) qColor.value = hexColor;
    if (qBg) qBg.value = hexBg;
    if (borderColInp) borderColInp.value = rgbToHex(cs.borderTopColor) || '#0b0c0d';
    const padNum = parseInt(cs.paddingTop, 10) || 0;
    const radNum = parseInt(cs.borderTopLeftRadius, 10) || 0;
    if (padInp) padInp.value = String(padNum);
    if (radInp) radInp.value = String(radNum);
    if (fsInp) fsInp.value = String(parseInt(cs.fontSize, 10) || 16);
    if (fwInp) fwInp.value = cs.fontWeight || '400';
    if (bwInp) bwInp.value = String(parseInt(cs.borderTopWidth, 10) || 0);
    if (alignInp) alignInp.value = cs.textAlign || 'left';

    document.querySelectorAll('.fg-preset-btn').forEach((btn) => {
      const oc = btn.getAttribute('onclick') || '';
      const pm = oc.match(/setForgeryPresetStyle\('([^']+)'\s*,\s*'?(\d+)'?\)/);
      if (!pm) return;
      const active = (pm[1] === 'pad' && Math.abs(padNum - Number(pm[2])) <= 2) ||
        (pm[1] === 'radius' && Math.abs(radNum - Number(pm[2])) <= 2);
      btn.classList.toggle('active', active);
    });
  }
}

function updateSelectedForgeryProp(prop, value) {
  const el = forgeryState.selectedNode;
  const doc = getForgeryDoc();
  if (!el || !doc?.body.contains(el)) return;

  const coalesceProps = new Set(['text', 'color', 'bg', 'borderColor', 'padding', 'radius', 'fontSize', 'borderWidth', 'href', 'src', 'class']);
  pushForgeryHistory(coalesceProps.has(prop) ? `${prop}:${el.tagName}` : null);
  if (prop === 'text') el.textContent = value;
  else if (prop === 'href') el.setAttribute('href', sanitizeForgeryHref(value));
  else if (prop === 'src') el.setAttribute('src', sanitizeForgeryImgSrc(value));
  else if (prop === 'class') el.setAttribute('class', String(value || '').replace(/[^\w\s-]/g, ''));
  else if (prop === 'color') {
    el.style.color = value;
    const ci = document.getElementById('fg-prop-color');
    const qi = document.getElementById('fg-q-color');
    if (ci) ci.value = value;
    if (qi) qi.value = value;
  }
  else if (prop === 'bg') {
    el.style.background = value === 'transparent' ? 'transparent' : value;
    if (value !== 'transparent') {
      const bi = document.getElementById('fg-prop-bg');
      const qb = document.getElementById('fg-q-bg');
      if (bi) bi.value = value;
      if (qb) qb.value = value;
    }
  }
  else if (prop === 'padding') el.style.padding = `${Math.max(0, Math.min(160, Number(value) || 0))}px`;
  else if (prop === 'margin') el.style.marginBlock = `${Math.max(0, Math.min(160, Number(value) || 0))}px`;
  else if (prop === 'radius') el.style.borderRadius = `${Math.max(0, Math.min(999, Number(value) || 0))}px`;
  else if (prop === 'borderWidth') {
    const w = Math.max(0, Math.min(16, Number(value) || 0));
    el.style.borderWidth = `${w}px`;
    if (w > 0 && (!el.style.borderStyle || el.style.borderStyle === 'none')) el.style.borderStyle = 'solid';
  }
  else if (prop === 'borderColor') el.style.borderColor = value;
  else if (prop === 'fontSize') el.style.fontSize = `${Math.max(10, Math.min(96, Number(value) || 16))}px`;
  else if (prop === 'fontWeight') el.style.fontWeight = value;
  else if (prop === 'textAlign') el.style.textAlign = value;
  else if (prop === 'shadow') {
    const map = {
      none: 'none',
      brutal: '5px 5px 0 #0B0C0D',
      soft: '0 12px 28px rgba(0,0,0,0.14)',
      neu: '8px 8px 16px rgba(0,0,0,0.16), -8px -8px 16px rgba(255,255,255,0.75)',
      glow: '0 0 22px rgba(99,102,241,0.45)',
    };
    el.style.boxShadow = map[value] || 'none';
  } else if (prop === 'layout') {
    if (value === 'block') { el.style.display = 'block'; }
    else if (value === 'flex-row') { el.style.display = 'flex'; el.style.flexDirection = 'row'; el.style.flexWrap = 'wrap'; el.style.gap = '14px'; }
    else if (value === 'flex-col') { el.style.display = 'flex'; el.style.flexDirection = 'column'; el.style.gap = '12px'; }
    else if (value === 'grid-2') { el.style.display = 'grid'; el.style.gridTemplateColumns = 'repeat(auto-fit, minmax(240px, 1fr))'; el.style.gap = '16px'; }
    else if (value === 'grid-3') { el.style.display = 'grid'; el.style.gridTemplateColumns = 'repeat(auto-fit, minmax(200px, 1fr))'; el.style.gap = '16px'; }
  }
  renderForgeryLayers();
  saveForgeryDraft();
}

function updateForgeryPageMeta(field, val) {
  if (forgeryState.mode === 'preview') {
    showToast('Switch to Edit mode to change page settings');
    return;
  }
  const doc = getForgeryDoc();
  if (!doc) return;
  pushForgeryHistory(`page:${field}`);
  if (field === 'title') {
    forgeryState.docTitle = String(val || 'Forged Site').slice(0, 100);
    doc.title = forgeryState.docTitle;
  } else if (field === 'bg' && doc.body) {
    doc.body.style.background = val;
  } else if (field === 'font' && doc.body) {
    const fonts = {
      sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
      mono: "'IBM Plex Mono', ui-monospace, Menlo, monospace",
      serif: "Georgia, 'Times New Roman', serif",
      display: "'Archivo Black', Impact, sans-serif",
    };
    doc.body.style.fontFamily = fonts[val] || fonts.sans;
  }
  saveForgeryDraft();
}

function forgeryNodeAction(act) {
  const el = forgeryState.selectedNode;
  const doc = getForgeryDoc();
  if (!el || !doc?.body.contains(el)) return;

  if (act === 'parent') {
    if (el.parentElement && el.parentElement !== doc.body) selectForgeryElement(el.parentElement);
    return;
  }
  pushForgeryHistory();
  if (act === 'up' && el.previousElementSibling) {
    el.parentElement.insertBefore(el, el.previousElementSibling);
  } else if (act === 'down' && el.nextElementSibling) {
    el.parentElement.insertBefore(el.nextElementSibling, el);
  } else if (act === 'duplicate') {
    const copy = el.cloneNode(true);
    copy.removeAttribute('data-fg-sel');
    el.parentElement.insertBefore(copy, el.nextSibling);
    selectForgeryElement(copy);
  } else if (act === 'delete') {
    const parent = el.parentElement;
    el.remove();
    selectForgeryElement(parent && parent !== doc.body ? parent : null);
  }
  renderForgeryLayers();
  saveForgeryDraft();
}

function renderForgeryLayers() {
  const box = document.getElementById('fg-layers-list');
  const doc = getForgeryDoc();
  if (!box || !doc?.body) return;
  box.textContent = '';

  const walk = (node, depth) => {
    Array.from(node.children).forEach((child) => {
      if (child.hasAttribute('data-fg-ui') || child.tagName === 'STYLE' || child.tagName === 'SCRIPT') return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fg-layer-item${child === forgeryState.selectedNode ? ' active' : ''}`;
      btn.style.paddingLeft = `${8 + depth * 12}px`;
      const cls = child.className && typeof child.className === 'string' ? `.${child.className.split(/\s+/)[0]}` : '';
      const preview = (child.children.length === 0 ? child.textContent : '').trim().slice(0, 18);
      btn.textContent = `<${child.tagName.toLowerCase()}>${cls}${preview ? ` "${preview}"` : ''}`;
      btn.onclick = () => selectForgeryElement(child);
      box.appendChild(btn);
      if (depth < 3 && child.children.length) walk(child, depth + 1);
    });
  };
  walk(doc.body, 0);
}

function renderForgeryPalette() {
  const box = document.getElementById('fg-blocks-list');
  if (!box) return;
  box.textContent = '';
  const cats = ['LAYOUT', 'SECTIONS', 'FORMS', 'ELEMENTS'];
  for (const cat of cats) {
    const hdr = document.createElement('div');
    hdr.className = 'fg-pal-cat';
    hdr.textContent = cat;
    box.appendChild(hdr);
    FORGERY_BLOCKS.filter((b) => b.cat === cat).forEach((b) => {
      const item = document.createElement('div');
      item.className = 'fg-block-card';
      item.draggable = true;
      item.innerHTML = `<div class="fg-block-title">${b.name}</div><div class="fg-block-desc">${b.desc}</div>`;
      item.addEventListener('dragstart', (e) => {
        forgeryState.dragBlockId = b.id;
        e.dataTransfer?.setData('text/plain', b.id);
      });
      item.addEventListener('dragend', () => {
        forgeryState.dragBlockId = null;
        clearForgeryDropMarkers();
      });
      item.addEventListener('click', () => insertForgeryBlock(b.id));
      box.appendChild(item);
    });
  }
}

function renderForgeryThemeGrid() {
  const box = document.getElementById('fg-themes-grid');
  if (!box) return;
  box.textContent = '';
  Object.entries(FORGERY_THEMES).forEach(([id, meta]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `fg-theme-card${forgeryState.theme === id ? ' active' : ''}`;
    btn.dataset.fgTheme = id;
    btn.innerHTML = `<span class="fg-theme-swatch" style="background:${meta.swatch}"></span><span>${meta.name}</span>`;
    btn.onclick = () => applyForgeryTheme(id);
    box.appendChild(btn);
  });
}

function setForgeryLeftTab(tab) {
  ['blocks', 'themes', 'layers'].forEach((t) => {
    document.getElementById(`fg-ltab-${t}`)?.classList.toggle('active', t === tab);
    document.getElementById(`fg-lpane-${t}`)?.classList.toggle('hidden', t !== tab);
  });
}

function setMobileForgeryTab(tab) {
  ['blocks', 'canvas', 'style'].forEach((t) => {
    document.getElementById(`fg-mob-${t}`)?.classList.toggle('active', t === tab);
    document.getElementById(`fg-pane-${t}`)?.classList.toggle('mob-active', t === tab);
  });
}

function bindForgeryDropzone() {
  const stage = document.getElementById('forgery-stage');
  const overlay = document.getElementById('forgery-drop-overlay');
  if (!stage) return;
  stage.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      overlay?.classList.add('active');
    }
  });
  stage.addEventListener('dragleave', (e) => {
    if (!stage.contains(e.relatedTarget)) overlay?.classList.remove('active');
  });
  stage.addEventListener('drop', async (e) => {
    overlay?.classList.remove('active');
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    e.preventDefault();
    if (!/\.(html?|txt)$/i.test(file.name)) return showToast('Drop an .html file to open in Forgery');
    if (file.size > 1024 * 1024) return showToast('HTML file exceeds 1MB cap');
    const html = await file.text();
    loadHtmlIntoForgery(html, file.name);
  });
}

async function handleForgeryHtmlImport(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    showToast('HTML file exceeds 1MB cap');
    inputEl.value = '';
    return;
  }
  const html = await file.text();
  loadHtmlIntoForgery(html, file.name);
  inputEl.value = '';
}

async function handleForgeryImgUpload(inputEl) {
  const file = inputEl?.files?.[0];
  if (!file || !file.type.startsWith('image/')) return;
  try {
    const resized = typeof downscaleImageForVision === 'function' ? await downscaleImageForVision(file) : file;
    const dataUrl = await new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(resized);
    });
    updateSelectedForgeryProp('src', dataUrl);
    const inp = document.getElementById('fg-prop-src');
    if (inp) inp.value = dataUrl;
    showToast('Image inserted');
  } catch (_) {
    showToast('Could not read image');
  }
  inputEl.value = '';
}

function importPlaygroundToForgery() {
  if (!currentHtml || currentHtml.length < 20) {
    return showToast('Build an app in Playground first');
  }
  loadHtmlIntoForgery(currentHtml, 'Playground App');
}

function resetForgeryBlank() {
  loadHtmlIntoForgery(FORGERY_STARTER_HTML, 'Starter template');
}

function exportForgeryHtml() {
  const html = buildCompleteForgeryHtml(true);
  downloadFile(`tungston-forgery-${Date.now()}.html`, html, 'text/html;charset=utf-8;');
  showToast('Downloaded .html');
}

function exportForgeryZip() {
  const html = buildCompleteForgeryHtml(true);
  if (typeof buildZipBlob !== 'function') return exportForgeryHtml();
  const blob = buildZipBlob([
    { name: 'index.html', content: html },
    { name: 'README.md', content: `# ${forgeryState.docTitle}\n\nForged visually with Tungston Forgery (https://tungston.pages.dev/#forgery).\n` },
  ]);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tungston-forgery-${Date.now()}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
  showToast('Downloaded .ZIP bundle');
}

function openForgeryCodeModal() {
  const modal = document.getElementById('forgery-code-modal');
  const ta = document.getElementById('forgery-code-editor');
  if (ta) ta.value = buildCompleteForgeryHtml(true);
  modal?.classList.add('open');
}

function closeForgeryCodeModal() {
  document.getElementById('forgery-code-modal')?.classList.remove('open');
}

function applyForgeryRawCode() {
  const ta = document.getElementById('forgery-code-editor');
  const html = (ta?.value || '').trim();
  if (!html || html.length < 15) return showToast('Enter valid HTML first');
  loadHtmlIntoForgery(html, 'Updated HTML');
  closeForgeryCodeModal();
}

function sendForgeryToPlayground(openDrop = false) {
  const html = buildCompleteForgeryHtml(true);
  if (typeof sendHtmlToPlayground === 'function') sendHtmlToPlayground(html);
  if (openDrop && typeof openDropModal === 'function') openDropModal();
}

let isPublishingForgery = false;
async function publishForgeryPermanent() {
  if (isPublishingForgery) return;
  isPublishingForgery = true;
  const html = buildCompleteForgeryHtml(true);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (typeof currentAuthSession !== 'undefined' && currentAuthSession?.access_token) {
      headers.Authorization = `Bearer ${currentAuthSession.access_token}`;
    }
    const res = await fetch('/api/publish', {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({ html, title: forgeryState.docTitle || 'Forged Site', showcase: false, promptHint: `Built in Forgery (${forgeryState.theme})` }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.url) throw new Error(data.error || 'Publish failed');
    if (data.id && data.adminKey) {
      try { localStorage.setItem(`tungston:app_admin:${data.id}`, data.adminKey); } catch (_) {}
    }
    if (typeof openPublishModal === 'function') openPublishModal(data);
    showToast(`Live at ${data.url}`);
  } catch (err) {
    showToast(err?.message || 'Could not publish');
  } finally {
    isPublishingForgery = false;
  }
}

function setForgeryPresetStyle(kind, val) {
  if (kind === 'pad') {
    updateSelectedForgeryProp('padding', val);
    const inp = document.getElementById('fg-prop-pad');
    if (inp) inp.value = String(val);
  } else if (kind === 'radius') {
    updateSelectedForgeryProp('radius', val);
    const inp = document.getElementById('fg-prop-radius');
    if (inp) inp.value = String(val);
  }
}

function loadForgeryTemplate(templateId) {
  const byId = Object.fromEntries(FORGERY_BLOCKS.map((b) => [b.id, b.html]));
  const specs = {
    saas: { title: 'SaaS Product — Built in Forgery', theme: 'brutalism', blocks: ['navbar', 'hero', 'features3', 'pricing', 'faq', 'newsletter', 'footer'] },
    portfolio: { title: 'Creator Portfolio — Built in Forgery', theme: 'glassmorphism', blocks: ['navbar', 'hero', 'bento', 'split2', 'testimonials', 'form', 'footer'] },
    holiday: { title: 'Holiday Promo — Built in Forgery', theme: 'christmas', blocks: ['navbar', 'hero', 'features3', 'pricing', 'newsletter', 'footer'] },
    blank: { title: 'New Custom Page', theme: 'original', blocks: ['hero'] },
  };
  const spec = specs[templateId] || specs.saas;
  const body = spec.blocks.map((k) => byId[k] || '').join('\n  ');
  const full = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><title>${spec.title}</title></head><body>\n  ${body}\n</body></html>`;
  loadHtmlIntoForgery(full, `${templateId.toUpperCase()} (${FORGERY_THEMES[spec.theme].name})`, true, spec.theme);
}

function openForgeryWithHtml(html) {
  window.__fgSkipAutoInit = true;
  switchView('forgery', true);
  window.__fgSkipAutoInit = false;
  initForgeryStudio(html);
}

window.initForgeryStudio = initForgeryStudio;
window.openForgeryWithHtml = openForgeryWithHtml;
window.loadForgeryTemplate = loadForgeryTemplate;
window.setForgeryPresetStyle = setForgeryPresetStyle;
window.setForgeryMode = setForgeryMode;
window.setForgeryViewport = setForgeryViewport;
window.setForgeryLeftTab = setForgeryLeftTab;
window.setMobileForgeryTab = setMobileForgeryTab;
window.applyForgeryTheme = applyForgeryTheme;
window.updateSelectedForgeryProp = updateSelectedForgeryProp;
window.updateForgeryPageMeta = updateForgeryPageMeta;
window.forgeryNodeAction = forgeryNodeAction;
window.undoForgery = undoForgery;
window.redoForgery = redoForgery;
window.handleForgeryHtmlImport = handleForgeryHtmlImport;
window.handleForgeryImgUpload = handleForgeryImgUpload;
window.importPlaygroundToForgery = importPlaygroundToForgery;
window.resetForgeryBlank = resetForgeryBlank;
window.exportForgeryHtml = exportForgeryHtml;
window.exportForgeryZip = exportForgeryZip;
window.openForgeryCodeModal = openForgeryCodeModal;
window.closeForgeryCodeModal = closeForgeryCodeModal;
window.applyForgeryRawCode = applyForgeryRawCode;
window.sendForgeryToPlayground = sendForgeryToPlayground;
window.publishForgeryPermanent = publishForgeryPermanent;
