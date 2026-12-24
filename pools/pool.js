{
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-copy]')
    if (!b) return
    const pre = b.closest('figure').querySelector('pre')
    try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'Copied' }
    catch { getSelection().selectAllChildren(pre); b.textContent = 'Press Ctrl+C' }
    setTimeout(() => { b.textContent = 'Copy' }, 2500)
  })

  // Live chain numbers from the block explorer. Nothing is shown if it doesn't answer.
  const facts = document.querySelector('[data-api]')
  const rate = h => {
    const u = ['H/s', 'kH/s', 'MH/s', 'GH/s', 'TH/s', 'PH/s', 'EH/s']
    let i = 0
    while (h >= 1000 && i < u.length - 1) { h /= 1000; i++ }
    return `${h.toFixed(h < 10 ? 2 : 1)} ${u[i]}`
  }
  const load = async () => {
    try {
      const r = await fetch(facts.dataset.api)
      if (!r.ok) return
      const s = await r.json()
      const set = (label, value) => {
        let row = [...facts.children].find(d => d.firstElementChild.textContent === label)
        if (!row) {
          row = document.createElement('div')
          row.append(document.createElement('dt'), document.createElement('dd'))
          row.firstElementChild.textContent = label
          facts.append(row)
        }
        row.lastElementChild.textContent = value
      }
      if (Number.isFinite(s.blocks)) set('Block height', s.blocks.toLocaleString('en-US'))
      if (facts.dataset.only !== 'height' && s.networkhashps > 0) set('Whole network', rate(s.networkhashps))
    } catch { /* keep the page as it is */ }
  }
  if (facts) { load(); setInterval(load, 60000) }
}
