// Runs in the page. Start from the reserved treatment as well as the ID,
// so a painted span or a button missing its destination cannot escape QA.
export function auditNameplates(names: Record<string, string>) {
  const modal = document.querySelector('dialog[open]')
  const ids = new Set<string>(), visible: string[] = [], errors: string[] = []
  const shown = (el: Element) => {
    const style = getComputedStyle(el)
    return el.getClientRects().length > 0 && style.visibility === 'visible' && style.opacity !== '0'
  }
  // A non-interactive payment can mask the lettering while the centre
  // still passes elementFromPoint. Also check the whole projected box.
  const occupied = Array.from(document.querySelectorAll(
    '.map-layer > :is(.payment, .train-marker, .wait-sign, .end-pin, .knob, .switch, .scenic-caption), .plaque, .objective, .badge-tray, .badge-tray .fired'
  )).filter(shown).map(el => el.getBoundingClientRect())
  for (const el of document.querySelectorAll('.place-nameplate, [data-place]')) {
    const id = el.getAttribute('data-place') ?? ''
    const label = 'Nameplate ' + (id || el.textContent?.trim() || '(unnamed)')
    if (!(el instanceof HTMLButtonElement) || el.type !== 'button' || !el.classList.contains('place-nameplate') ||
        (el.hasAttribute('role') && el.getAttribute('role') !== 'button')) {
      errors.push(label + ' must be a native nameplate button')
      continue
    }
    if (!id || !Object.hasOwn(names, id)) errors.push(label + ' has no valid destination ID')
    if (ids.has(id)) errors.push(label + ' duplicates a destination ID')
    ids.add(id)
    if (el.getAttribute('aria-label')?.trim() !== 'Visit ' + names[id]) errors.push(label + ' needs an accessible destination name')
    // An open modal makes the whole table inert. A hidden label still has
    // an identity, but no target to measure until it returns to the map.
    if (modal && !modal.contains(el)) continue
    if (!shown(el)) continue
    visible.push(id)
    if (el.matches(':disabled') || el.tabIndex < 0 || el.closest('[inert], [aria-disabled=true], [aria-hidden=true]')) {
      errors.push(label + ' is unavailable to input')
    }
    const r = el.getBoundingClientRect()
    if (r.width < 44 || r.height < 44) errors.push(label + ' is smaller than 44 × 44 CSS px')
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) errors.push(label + ' leaves the viewport')
    if (occupied.some(o => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top)) {
      errors.push(label + ' overlaps another map annotation')
    }
    occupied.push(r)
    if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) {
      errors.push(label + ' is covered at its centre')
    }
  }
  return { visible, errors }
}
