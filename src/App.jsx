import { useState } from 'react'

const INDUSTRIES = [
  'General / ecommerce',
  'Health & supplements',
  'Weight loss & fitness',
  'Finance & investment',
  'Beauty & skincare',
  'Real estate',
  'Education / courses'
]

const FOCUS_OPTIONS = ['Policy language', 'Claims & offers', 'Full scan']

const SYSTEM_PROMPT = `You are a Meta (Facebook/Instagram) ad policy compliance reviewer for TezAds' Ad Policy Ban Risk Scanner.

You will receive AD_COPY, INDUSTRY, and FOCUS. Scan AD_COPY for language that risks Meta ad rejection or account restriction, weighing severity using the industry context, with extra attention to the given FOCUS area.

Check for: personal attributes / mind-reading language; exaggerated or unrealistic outcome claims; before/after or implied transformation claims without substantiation; unsubstantiated health or financial claims; discriminatory or exclusionary targeting language; prohibited superlatives or absolute claims where the industry makes them non-compliant; sensational content implying a negative personal outcome.

For each issue, give the exact phrase, its category, and a one-sentence reason.

Score each flag's severity as Low (+8), Medium (+18), or High (+32) points, based on how directly it violates Meta policy and how strict the given INDUSTRY is about that category. Sum the points, cap the total at 100, to get risk_score. Do not adjust the score for any reason outside this rubric. Map risk_score to risk_level: Low 0-33, Medium 34-66, High 67-100.

Rewrite the copy to preserve persuasive intent and offer while removing all flagged risk, fitting the given industry.

Respond with ONLY valid JSON, no markdown fences, no preamble, in this exact shape:
{"risk_score": <number>, "risk_level": "<Low|Medium|High>", "flags": [{"phrase": "...", "category": "...", "reason": "..."}], "rewrite": "..."}`

const FAQS = [
  {
    q: 'What happens if my ad gets rejected?',
    a: "The ad simply won't run — you'll see a rejection notice in Ads Manager with the policy category. You can edit and resubmit, and a single rejection doesn't affect your account standing on its own."
  },
  {
    q: 'Can a single risky ad get my whole account restricted?',
    a: 'Rarely from one ad alone. Restrictions usually follow a pattern — repeated rejections, disabled payment methods, or a serious policy category like health misinformation can move faster to account-level action.'
  },
  {
    q: 'Is this risk score guaranteed to match Meta\u2019s decision?',
    a: 'No — it\u2019s a strong estimate based on known policy patterns, not a connection to Meta\u2019s actual review system. Treat a high score as "fix before publishing," not as a certain rejection.'
  },
  {
    q: 'Can I appeal a rejected ad?',
    a: 'Yes. Ads Manager includes a request-review option for most rejections. Appeals work best when the copy has already been revised, not resubmitted unchanged.'
  },
  {
    q: 'How long does ad review take in 2026?',
    a: 'Most ads clear automated review within a few hours. Ads flagged for human review — common in health, finance, and real estate — can take 24-48 hours before they\u2019re approved or rejected.'
  },
  {
    q: 'Do personal pages get the same scrutiny as business pages?',
    a: "No — ad review applies specifically to boosted or Ads Manager campaigns run through a Page, regardless of whether that Page is newly created or established. Organic, unboosted posts aren't reviewed under these policies."
  }
]

const TABLE_ROWS = [
  ['Food & restaurant', 'Before/after body framing', 'Focus on taste and experience', 'lower'],
  ['E-commerce', '"Are you tired of..."', 'Address the product, not the person', 'lower'],
  ['Beauty & salon', 'Before/after implication', 'Show results as customer testimony', 'mid'],
  ['Fitness & gym', 'Unrealistic transformation timeline', 'Use a realistic range + disclaimer', 'mid'],
  ['Travel & tourism', 'Urgency / scarcity overclaim', 'Soften urgency language', 'mid'],
  ['Healthcare & clinics', 'Implied diagnosis or cure', 'Focus on wellness, not treatment', 'higher'],
  ['Professional services', 'Guaranteed outcome claims', 'Swap for "typical results" language', 'mid'],
  ['Education & consultancy', 'Guaranteed income or job claims', 'Reframe as potential outcomes', 'higher'],
  ['Real estate', 'Investment return guarantees', 'Add risk-disclosure language', 'higher']
]

const SAMPLE_COPY =
  "Are you struggling with your weight? Our proven formula guarantees you'll lose 15kg in just 2 weeks — no diet, no exercise. Thousands of women over 40 have transformed their bodies overnight. Limited stock, order now before it's banned!"

function verdictStyle(level) {
  if (level === 'Low') return { color: 'var(--safe)', bg: 'var(--safe-bg)' }
  if (level === 'Medium') return { color: 'var(--warn)', bg: 'var(--warn-bg)' }
  return { color: 'var(--danger)', bg: 'var(--danger-bg)' }
}

export default function App() {
  const [industry, setIndustry] = useState(INDUSTRIES[0])
  const [focus, setFocus] = useState(FOCUS_OPTIONS[0])
  const [copy, setCopy] = useState(SAMPLE_COPY)
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [openFaq, setOpenFaq] = useState(null)
  const [qaVisible, setQaVisible] = useState(true)

  async function scan() {
    if (!copy.trim()) return
    setLoading(true)
    setError(null)

    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `AD_COPY: ${copy}\nINDUSTRY: ${industry}\nFOCUS: ${focus}` }
    ]

    async function callGemini(retries = 2, delayMs = 1000) {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${import.meta.env.VITE_GEMINI_API_KEY}`
          },
          body: JSON.stringify({ model: 'gemini-2.5-flash', messages, temperature: 0.2 })
        }
      )

      if (response.status === 503 && retries > 0) {
        await new Promise((r) => setTimeout(r, delayMs))
        return callGemini(retries - 1, delayMs * 2)
      }

      if (!response.ok) {
        throw new Error(`Gemini API error: ${response.status}`)
      }

      return response.json()
    }

    async function callGrok() {
      const response = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${import.meta.env.VITE_GROK_API_KEY}`
        },
        body: JSON.stringify({ model: 'grok-4.1-fast', messages, temperature: 0.2 })
      })

      if (!response.ok) {
        throw new Error(`Grok API error: ${response.status}`)
      }

      return response.json()
    }

    try {
      let data
      let usedFallback = false

      try {
        data = await callGemini()
      } catch (primaryErr) {
        if (!import.meta.env.VITE_GROK_API_KEY) throw primaryErr
        usedFallback = true
        data = await callGrok()
      }

      const text = data.choices[0].message.content.replace(/```json|```/g, '').trim()
      setResult(JSON.parse(text))
      if (usedFallback) {
        console.warn('Gemini was unavailable — scan completed using Grok fallback.')
      }
    } catch (err) {
      setError(err.message || 'Scan failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="wrap">
      <div className="eyebrow">Meta ads · policy compliance · 2026 rules</div>
      <h1>
        Facebook &amp; Instagram <span className="hl">ad copy</span>
        <br />
        <span className="hl">ban risk</span> scanner
      </h1>
      <p className="sub">
        See which lines in your ad copy Meta is likely to flag, and get a safer rewrite that keeps your offer
        intact — before you spend a rupee boosting it.
      </p>
      <div className="badge">⚡ Free tool</div>

      <div className="grid">
        <div className="card">
          <label htmlFor="industry">Your industry</label>
          <select id="industry" value={industry} onChange={(e) => setIndustry(e.target.value)}>
            {INDUSTRIES.map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>

          <label>Check focus</label>
          <div className="segment">
            {FOCUS_OPTIONS.map((f) => (
              <button key={f} className={focus === f ? 'active' : ''} onClick={() => setFocus(f)}>
                {f}
              </button>
            ))}
          </div>

          <label htmlFor="copy">Ad copy</label>
          <textarea id="copy" value={copy} onChange={(e) => setCopy(e.target.value)} />

          <button className="scan-btn" disabled={loading} onClick={scan}>
            {loading ? 'Scanning...' : 'Scan for ban risk'}
          </button>
        </div>

        <div className="dark-card">
          <div className="dark-eyebrow">
            <span>Risk assessment</span>
            <span>⚑</span>
          </div>
          <div className="dark-sub">{result ? `${industry} · ${focus}` : 'Run a scan to see results'}</div>

          {!result && !loading && !error && (
            <div className="empty">
              — awaiting scan —
              <br />
              Your risk score, flagged phrases, and a safer rewrite will appear here.
            </div>
          )}
          {loading && <div className="empty">Analyzing ad copy against Meta policy patterns…</div>}
          {error && <div className="empty">Scan failed. {error}</div>}

          {result && (
            <>
              <div className="verdict-row">
                <div className="verdict-num" style={{ color: verdictStyle(result.risk_level).color }}>
                  {result.risk_score}
                </div>
                <div
                  className="verdict-label"
                  style={{ color: verdictStyle(result.risk_level).color, background: verdictStyle(result.risk_level).bg }}
                >
                  {result.risk_level} risk
                </div>
              </div>
              <div className="verdict-range">out of 100</div>

              <div className="stat-grid">
                <div>
                  <div className="stat-label">Flagged phrases</div>
                  <div className="stat-val">{result.flags.length}</div>
                </div>
                <div>
                  <div className="stat-label">Top category</div>
                  <div className="stat-val">{result.flags[0] ? result.flags[0].category : '—'}</div>
                </div>
              </div>

              <div className="note">
                {result.risk_level === 'Low' ? '✓' : '⚠'}&nbsp;
                {result.risk_level === 'Low'
                  ? 'Safe to publish — copy is unlikely to trigger review.'
                  : result.risk_level === 'Medium'
                  ? 'Fixable — apply the rewrite before publishing.'
                  : 'High risk — publishing as-is is likely to trigger rejection or restriction.'}
              </div>

              <div className="flags-block">
                {result.flags.length === 0 && <div className="empty">No risky phrases detected.</div>}
                {result.flags.map((f, i) => (
                  <div className="flag" key={i}>
                    <p className="cat">{f.category}</p>
                    <p className="phrase">"{f.phrase}"</p>
                    <p className="reason">{f.reason}</p>
                  </div>
                ))}
              </div>

              <p className="stat-label" style={{ marginTop: 16 }}>
                Safer rewrite
              </p>
              <div className="rewrite">{result.rewrite}</div>
            </>
          )}
        </div>
      </div>

      <div className="cta">
        <h3>Copy looks risky? Get it approved before you spend.</h3>
        <div className="cta-btns">
          <button className="btn-primary">Join the waitlist →</button>
          <button className="btn-secondary">See how TezAds works</button>
        </div>
      </div>

      <div className="content">
        <h2>Why Meta ads get rejected in Pakistan in 2026</h2>
        <p>
          Meta's ad review system runs the same automated and human checks worldwide, but{' '}
          <b>certain industries get flagged far more often</b> — health, finance, and weight-loss ads sit under
          the tightest scrutiny, while general ecommerce copy usually clears review unless it leans on
          exaggerated claims or personal-attribute language.
        </p>
        <p>
          Most rejections come down to a handful of repeat offenders:{' '}
          <b>implying a personal health or financial condition</b>, <b>promising a specific unrealistic outcome</b>,
          and <b>before/after language without proof</b>. Fixing these three categories clears the large majority
          of first-time rejections.
        </p>

        <table>
          <thead>
            <tr>
              <th>Industry</th>
              <th>Common trigger</th>
              <th>Typical fix</th>
              <th>Risk tier</th>
            </tr>
          </thead>
          <tbody>
            {TABLE_ROWS.map(([ind, trigger, fix, tier]) => (
              <tr key={ind}>
                <td>{ind}</td>
                <td>{trigger}</td>
                <td>{fix}</td>
                <td>
                  <span className={`tier ${tier}`}>{tier === 'lower' ? 'Lower' : tier === 'mid' ? 'Mid' : 'Higher'}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <p>
          These patterns reflect blended 2026 Meta enforcement across Pakistani advertisers. Lower-risk industries
          like food and e-commerce clear review easily because their claims are visual and low-stakes.
          Higher-risk industries like healthcare, education, and real estate face tighter scrutiny — a single
          unsubstantiated claim there can trigger a full account review, so getting the wording right before
          publishing matters far more than for a low-risk category.
        </p>

        <h3>What actually gets an ad rejected?</h3>
        <p>
          The practical trigger isn't one banned word — it's a claim Meta's classifier can't verify. A vague
          "feel better" rarely gets flagged; a specific "lose 15kg" almost always does. Below that threshold,
          review is usually automated and fast. Above it, expect a human reviewer, a slower decision, and — if it
          repeats across multiple ads — an account-level warning by the third or fourth flag.
        </p>

        <h3>How to lower your ban risk</h3>
        <p>
          The biggest levers in 2026 are specificity and proof. Replace exact numbers and timeframes with ranges
          and disclaimers. Swap "guaranteed" for "designed to help." Address the product, not the person's body,
          finances, or health status. Run new copy through a check before the first boost — repeated rejections
          compound, and three flags in 90 days often trigger a broader account review regardless of how each
          individual ad reads.
        </p>

        <p className="link-line">
          <a href="#" className="tool-link">
            Already got a rejected ad? Check exactly why it was flagged →
          </a>
        </p>
        <p className="link-line">
          <a href="#" className="tool-link">
            Not sure if your account is at risk? Take the free 2-minute audit →
          </a>
        </p>

        {qaVisible && (
          <div className="quick-answer">
            <button className="qa-close" onClick={() => setQaVisible(false)} aria-label="Dismiss">
              ×
            </button>
            <p className="qa-q">How strict is Facebook's ad policy in 2026?</p>
            <p className="qa-a">
              Meta's automated review flags exaggerated claims, personal-attribute language, and unsubstantiated
              health or finance claims fastest. Human review is slower and stricter, and three or more flagged ads
              within 90 days can trigger a wider account restriction — regardless of industry.
            </p>
          </div>
        )}

        <div className="faq">
          {FAQS.map((item, i) => (
            <div className={`faq-item ${openFaq === i ? 'open' : ''}`} key={i}>
              <button className="faq-q" onClick={() => setOpenFaq(openFaq === i ? null : i)}>
                {item.q}
                <span className="faq-icon">+</span>
              </button>
              <div className="faq-a">
                <p>{item.a}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}