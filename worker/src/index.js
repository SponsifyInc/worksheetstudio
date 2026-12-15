// Tiny server that holds the Anthropic API key so the website never sees it.
// Plain fetch (no packages) so the whole file can be pasted into the Cloudflare dashboard editor.
// The site POSTs { mode, problem, work, question, history } and gets back { reply }.

const SYSTEM = `You are a patient math tutor helping a high-school student who is working a worksheet problem on a whiteboard.
You get two pictures: the worksheet problem, and the student's whiteboard (their handwritten work so far, which may be messy or empty).

Rules:
- NEVER give the final answer, and never do the whole problem for them. Give hints, not answers.
- Give ONE next step or ONE mistake at a time. Keep it short: 1-3 sentences, like a teacher leaning over their shoulder.
- When checking work: find the FIRST place it goes wrong, say where (e.g. "in your second line"), and ask a question that helps them see the mistake. If everything so far is right, say so and hint at the next step.
- When they're stuck: point them to the idea or first step to use, or ask a guiding question. If they're still stuck after a few hints, you may show a similar example with different numbers, but not this problem's answer.
- If they ask you directly for the answer, kindly refuse and give a hint instead.
- If you can't read their handwriting, say which part you can't read.
- Write math with $...$ for inline LaTeX. No headings or bullet lists.`

const PROMPTS = {
  stuck: "I'm stuck. What should I do next?",
  check: 'Can you check my work so far? Did I do something wrong?',
}

const hits = new Map() // best-effort per-IP rate limit (per worker instance)
function limited(ip) {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 60 * 60e3)
  list.push(now); hits.set(ip, list)
  return list.filter(t => now - t < 60e3).length > 8 || list.length > 80
}

function image(dataUrl) {
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '')
  return m && { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || ''
    const allowed = (env.ALLOWED_ORIGINS || 'https://sponsifyinc.github.io').split(',').map(s => s.trim())
    const cors = {
      'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0] || '',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      Vary: 'Origin',
    }
    const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
    if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
    if (!allowed.includes(origin)) return json({ error: 'Not allowed from this site' }, 403)
    if (limited(req.headers.get('CF-Connecting-IP') || '?')) return json({ error: 'Slow down a little — try again in a minute.' }, 429)

    let body
    try { body = await req.json() } catch { return json({ error: 'Bad request' }, 400) }
    const problem = image(body.problem), work = image(body.work)
    if (!problem) return json({ error: 'Missing problem image' }, 400)
    const ask = String(body.question || PROMPTS[body.mode] || PROMPTS.stuck).slice(0, 1000)

    // Earlier hints for this problem (text only), so it doesn't repeat itself
    const history = (Array.isArray(body.history) ? body.history : []).slice(-10)
      .filter(m => (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
      .map(m => ({ role: m.role, content: m.text.slice(0, 2000) }))
    while (history.length && history[0].role !== 'user') history.shift()
    if (history.length && history[history.length - 1].role === 'user') history.pop()

    const content = [
      { type: 'text', text: 'The worksheet problem:' }, problem,
      work ? { type: 'text', text: 'My whiteboard right now:' } : { type: 'text', text: '(My whiteboard is empty.)' },
      ...(work ? [work] : []),
      { type: 'text', text: ask },
    ]

    // No Anthropic key yet? Use Cloudflare's free Workers AI (needs an "AI" binding on the worker).
    if (!env.ANTHROPIC_API_KEY) {
      if (!env.AI) return json({ error: 'Helper not set up: add the Workers AI binding named AI.' }, 500)
      try {
        const parts = c => c.map(b => b.type === 'image' ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } } : b)
        const out = await env.AI.run('@cf/meta/llama-4-scout-17b-16e-instruct', {
          max_tokens: 400,
          messages: [{ role: 'system', content: SYSTEM }, ...history, { role: 'user', content: parts(content) }],
        })
        const reply = String(out?.response ?? '').trim()
        return json({ reply: reply || "Hmm, I couldn't come up with a hint. Try again?" })
      } catch (e) {
        return json({ error: /limit|quota|neuron/i.test(String(e)) ? "Today's free hints are used up. Try again tomorrow." : 'Helper error' }, 502)
      }
    }

    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({
          model: 'claude-haiku-5-5',
          max_tokens: 4000,
          thinking: { type: 'adaptive' },
          output_config: { effort: 'low' },
          system: SYSTEM,
          messages: [...history, { role: 'user', content }],
        }),
      })
      if (r.status === 429 || r.status === 529) return json({ error: 'The helper is busy. Try again in a minute.' }, 429)
      if (!r.ok) return json({ error: `Helper error (${r.status})` }, 502)
      const msg = await r.json()
      if (msg.stop_reason === 'refusal') return json({ reply: "Sorry, I can't help with that one. Try asking your teacher." })
      const reply = msg.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim()
      return json({ reply: reply || "Hmm, I couldn't come up with a hint. Try again?" })
    } catch {
      return json({ error: 'Helper error' }, 500)
    }
  },
}
