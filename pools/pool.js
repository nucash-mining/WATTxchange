{
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-copy]')
    if (!b) return
    const pre = b.closest('figure').querySelector('pre')
    try { await navigator.clipboard.writeText(pre.textContent); b.textContent = 'Copied' }
    catch { getSelection().selectAllChildren(pre); b.textContent = 'Press Ctrl+C' }
    setTimeout(() => { b.textContent = 'Copy' }, 2500)
  })
}
