import { useEffect, useRef, type ReactNode } from 'react'

const icons = {
  books:<path d="M3 4h4v16H3zM8 4h4v16H8zM14 5l4-1 3.5 15-4 1zM3 15h9"/>,
  history:<path d="M3 4v6h6M3 10a9 9 0 1 1 .8 6M12 7v5l3 2"/>,
  star:<path d="m12 2 3.1 6.4 7 1-5 5 1.2 7L12 18l-6.3 3.4 1.2-7-5-5 7-1Z"/>,
  folder:<path d="M2 6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2ZM2 10h20"/>,
  covers:<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>,
  list:<path d="M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13"/>,
  edit:<path d="m4 15 12-12 5 5-12 12-6 1ZM13 6l5 5"/>,
  bookmark:<path d="M5 4q0-2 2-2h10q2 0 2 2v17l-7-5-7 5Z"/>,
  spread:<path d="M2 4h8l2 2 2-2h8v16h-8l-2 1-2-1H2zM12 6v15"/>,
  single:<rect x="5" y="2" width="14" height="20" rx="2"/>,
  scroll:<path d="M5 1v4h14V1M5 23v-4h14v4M5 8h14v8H5z"/>,
  crop:<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M7 7h10v10H7z"/>,
  check:<path d="m4 12 5 5L20 6"/>,
  minus:<path d="M4 12h16"/>,
  close:<path d="M5 5l14 14M5 19 19 5"/>,
  back: <path d="m15 5-7 7 7 7"/>,
  next: <path d="m9 6 6 6-6 6"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  plus: <path d="M12 4v16M4 12h16"/>,
  search: <><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/></>,
  score: <><path d="M3 5h18M3 10h6M3 15h4M15 18V7l4 3"/><ellipse cx="12" cy="18" rx="3" ry="2" fill="currentColor"/></>,
  waterfall: <path d="M4 6v7m5-3v10m6-16v8m5-2v6" strokeWidth="3.2"/>,
  options: <><path d="M3 7h4m4 0h10M3 17h10m4 0h4"/><circle cx="9" cy="7" r="2.1"/><circle cx="15" cy="17" r="2.1"/></>,
  play: <path d="M7.5 4.8 19 12 7.5 19.2Z" fill="currentColor" strokeWidth="2.5"/>,
  pause: <path d="M8 5v14m8-14v14" strokeWidth="4"/>,
  stop: <rect x="5" y="5" width="14" height="14" rx="2.6" fill="currentColor" stroke="none"/>,
  rewind: <><path d="M8 2 4.5 5.5 8 9M5 5.5h7.5a8 8 0 1 1-8 9"/><path d="M14.6 10.4H11l-.3 3a2.8 2.8 0 0 1 3.5.2c1.9 2.1-.9 5.1-3.9 3" strokeWidth="1.45"/></>,
  forward: <><path d="m16 2 3.5 3.5L16 9m3-3.5h-7.5a8 8 0 1 0 8 9"/><path d="M13.6 10.4H10l-.3 3a2.8 2.8 0 0 1 3.5.2c1.9 2.1-.9 5.1-3.9 3" strokeWidth="1.45"/></>,
  skip: <path d="m5 6 9 6-9 6ZM18 6v12"/>,
  tempo: <path d="M4 17a9 9 0 1 1 16 0M12 14l5-6M4 18h16"/>,
  metronome: <path d="M14 7 13 3h-3L4 21h15l-2.5-8M11 17l9-12M8 17h7"/>,
  loop: <path d="M17 3l3.5 3.5L17 10M20 6.5H7a4 4 0 0 0-4 4m4 10.5-3.5-3.5L7 14m-3 3.5h13a4 4 0 0 0 4-4"/>,
  keys: <><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M9 6v12m6-12v12M8 6v6h2V6m4 0v6h2V6"/></>,
  sound: <path d="M4 9h4l5-4v14l-5-4H4ZM16 9a4.4 4.4 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/>,
  muted: <path d="M4 9h4l5-4v14l-5-4H4Zm13 1 4 4m0-4-4 4"/>,
}

export function ScoreIcon({ name }: { name:keyof typeof icons }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icons[name]}</svg>
}

export function ScoreHeader({ title, back, onBack, detail, center, onTitle, children }: {
  title: string; back: string; onBack: () => void; detail?: ReactNode; center?:ReactNode; onTitle?: () => void; children?: ReactNode
}) {
  return <header className="score-top">
    <button className="score-back" type="button" aria-label={back} onClick={onBack}><ScoreIcon name="back"/></button>
    <div className="score-identity"><h1 title={title}>{onTitle?<button className="score-title-button" onClick={onTitle}>{title}</button>:title}</h1>{detail && <div className="score-subtitle">{detail}</div>}</div>
    {center}
    <div className="score-actions score-header-actions">{children}</div>
  </header>
}

export function ScoreDialog({ title, closeLabel, onClose, children }: {
  title: string; closeLabel: string; onClose: () => void; children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (!node) return
    node.showModal()
    return () => { if (node.open) node.close() }
  }, [])
  return <dialog ref={dialog} className="score-dialog" aria-label={title}
    onCancel={event=>{event.preventDefault();onClose()}}>
    <header><h2>{title}</h2><button type="button" aria-label={closeLabel} onClick={onClose}>×</button></header>
    {children}
  </dialog>
}
