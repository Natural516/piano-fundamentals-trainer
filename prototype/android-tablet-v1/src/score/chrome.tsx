import { useEffect, useRef, type ReactNode } from 'react'

export function ScoreHeader({ title, back, onBack, detail, onTitle, children }: {
  title: string; back: string; onBack: () => void; detail?: ReactNode; onTitle?: () => void; children?: ReactNode
}) {
  return <header className="score-top">
    <button className="score-back" type="button" aria-label={back} onClick={onBack}><span aria-hidden="true">←</span></button>
    <div className="score-identity"><h1 title={title}>{onTitle?<button className="score-title-button" onClick={onTitle}>{title}</button>:title}</h1>{detail && <div className="score-subtitle">{detail}</div>}</div>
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
