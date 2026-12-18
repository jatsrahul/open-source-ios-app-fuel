import { useEffect, useRef } from 'preact/hooks'
import { Icon } from './icons.jsx'

/** Bottom sheet with a scrim; swipe the grabber down or tap outside to close. */
export function Sheet({ title, onClose, tall, children, footer, headExtra, label }) {
  const ref = useRef(null)
  const startY = useRef(null)
  useEffect(() => {
    const key = e => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', key)
    const prev = document.activeElement
    ref.current && ref.current.focus()
    return () => { document.removeEventListener('keydown', key); prev && prev.focus && prev.focus() }
  }, [])
  return (
    <>
      <div class="scrim" onClick={onClose} />
      <section ref={ref} tabIndex={-1} class={'sheet' + (tall ? ' tall' : '')} role="dialog" aria-modal="true" aria-label={label || title}
        onTouchStart={e => { if (e.target.closest('.sheet-grab, .sheet-head')) startY.current = e.touches[0].clientY }}
        onTouchEnd={e => { if (startY.current != null && e.changedTouches[0].clientY - startY.current > 80) onClose(); startY.current = null }}>
        <div class="sheet-grab" aria-hidden="true" />
        <header class="sheet-head">
          <h2>{title}</h2>
          {headExtra}
          <button class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>
        <div class="sheet-body">{children}</div>
        {footer}
      </section>
    </>
  )
}
