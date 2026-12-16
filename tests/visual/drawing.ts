// Runs in the browser. A partially covered button can still have a usable
// centre. Compare complete targets and keep long notices clear of the HUD.
export function auditDrawing() {
  const problems: string[] = []
  if (document.querySelector('dialog[open]') || !document.querySelector('.routing, .edit-dock, .end-pin.extend, .plot-pin')) return problems
  const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  // The three Works buttons sit over the 3D plots. Check the whole 44px
  // square, even if a finger can still reach the centre under the strip.
  const plots = [...document.querySelectorAll<HTMLElement>('.plot-pin')]
  const hud = document.querySelectorAll<HTMLElement>('main > .plaque, .objective, .badge-tray, .lever')
  for (const [i, plot] of plots.entries()) {
    const r = plot.getBoundingClientRect()
    if (r.width < 44 || r.height < 44 || r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) {
      problems.push(plot.title + ' plot is small or off screen')
    }
    for (const other of [...plots.slice(0, i), ...hud]) {
      const rect = other.getBoundingClientRect()
      if (rect.width && rect.height && overlaps(r, rect)) problems.push(plot.title + ' overlaps ' + (other.title || other.className))
    }
  }
  const items = Array.from(document.querySelectorAll<HTMLElement>('.dock button, .lever, .camera-toggle, .rotation button, .camera button'))
    .map(el => ({ el, name: el.getAttribute('aria-label') || el.textContent, r: el.getBoundingClientRect() }))
    .filter(i => i.r.width && i.r.height)
  for (const [i, { el, r, name }] of items.entries()) {
    if (r.width < 44 || r.height < 44) problems.push(name + ' is small')
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight ||
        el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) problems.push(name + ' clips')
    if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) problems.push(name + ' is covered')
    for (const other of items.slice(0, i)) if (overlaps(r, other.r)) problems.push(name + ' overlaps ' + other.name)
  }
  // The active pin draws in the overlay but takes input on the board.
  for (const el of document.querySelectorAll('.end-pin.extend, .end-pin.selected')) {
    const r = el.getBoundingClientRect()
    if (r.width < 44 || r.height < 44) problems.push('Active pin is small')
    if (r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight) problems.push('Active pin clips')
    if (!(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) instanceof HTMLCanvasElement)) {
      problems.push('Active pin is covered')
    }
    for (const other of items) if (overlaps(r, other.r)) problems.push('Active pin overlaps ' + other.name)
  }
  const ticket = document.querySelector('.objective')?.getBoundingClientRect()
  if (ticket) {
    for (const el of document.querySelectorAll('.menus, .brand, .accounts, .badge-tray')) {
      if (overlaps(ticket, el.getBoundingClientRect())) problems.push('Ticket overlaps ' + el.className)
    }
  }
  return problems
}
