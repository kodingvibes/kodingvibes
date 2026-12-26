'use client'

import { Children, Component, createRef, isValidElement } from 'react'
import { canAnimate, EASE_OUT } from '@/lib/motion'

interface ListMotionProps {
  as?: 'div' | 'ul'
  className?: string
  /** Los nuevos crecen y empujan lo de abajo, también fuera de esta lista. */
  grow?: boolean
  /** De dónde entran los nuevos, en píxeles. */
  enterY?: number
  /** z-index de los que se van, si la lista está sobre un menú o un aviso. */
  layer?: number
  children: React.ReactNode
}

type Before = { boxes: Map<Element, DOMRect>; parent: DOMRect }

const keysOf = (children: React.ReactNode) =>
  Children.toArray(children)
    // Lo que llega del servidor puede no traer la clave: al menos cuenta.
    .map((child) => (isValidElement(child) ? child.key : ''))
    .join('|')

const onScreen = (box: DOMRect) => box.bottom > 0 && box.top < window.innerHeight

/**
 * Lista cuyos elementos se deslizan a su nuevo sitio cuando cambia: los nuevos
 * aparecen, los quitados se desvanecen y el resto se reacomoda. Los hijos
 * necesitan `key`.
 *
 * Es una clase porque getSnapshotBeforeUpdate es la única forma de medir justo
 * antes de que React toque el DOM.
 */
export class ListMotion extends Component<ListMotionProps> {
  private ref = createRef<HTMLElement>()

  getSnapshotBeforeUpdate(previous: ListMotionProps): Before | null {
    const parent = this.ref.current
    if (!parent || keysOf(previous.children) === keysOf(this.props.children) || !canAnimate()) return null

    const boxes = new Map<Element, DOMRect>()
    for (const child of Array.from(parent.children)) boxes.set(child, child.getBoundingClientRect())
    return { boxes, parent: parent.getBoundingClientRect() }
  }

  componentDidUpdate(_props: ListMotionProps, _state: unknown, before: Before | null) {
    const parent = this.ref.current
    if (!parent || !before) return

    const offset = parent.getBoundingClientRect()
    const children = Array.from(parent.children)
    const removed = before.boxes.size > children.filter((child) => before.boxes.has(child)).length
    const grow = Boolean(this.props.grow) && !removed

    for (const child of children) {
      const now = child.getBoundingClientRect()
      const old = before.boxes.get(child)
      before.boxes.delete(child)

      if (!old) {
        if (grow) {
          child.animate(
            [
              { height: '0px', opacity: 0, overflow: 'hidden' },
              { height: `${now.height}px`, opacity: 1, overflow: 'hidden' },
            ],
            { duration: 260, easing: EASE_OUT }
          )
        } else if (onScreen(now)) {
          child.animate(
            [{ opacity: 0, transform: `translateY(${this.props.enterY ?? 8}px)` }, { opacity: 1, transform: 'none' }],
            { duration: 220, easing: EASE_OUT }
          )
        }
        continue
      }

      if (grow) continue

      const x = old.left - before.parent.left - (now.left - offset.left)
      const y = old.top - before.parent.top - (now.top - offset.top)
      if ((Math.abs(x) < 1 && Math.abs(y) < 1) || (!onScreen(old) && !onScreen(now))) continue
      child.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], {
        duration: 260,
        easing: EASE_OUT,
      })
    }

    // Lo que queda ya no está en la lista: se desvanece una copia en su sitio.
    before.boxes.forEach((box, child) => {
      if (!onScreen(box)) return
      const inherited = getComputedStyle(parent)
      const ghost = document.createElement('div')
      ghost.appendChild(child.cloneNode(true))
      ghost.setAttribute('aria-hidden', 'true')
      Object.assign(ghost.style, {
        position: 'fixed',
        left: `${box.left}px`,
        top: `${box.top}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
        color: inherited.color,
        fontSize: inherited.fontSize,
        lineHeight: inherited.lineHeight,
        overflow: 'hidden',
        listStyle: 'none',
        pointerEvents: 'none',
        zIndex: String(this.props.layer ?? 30),
      })
      document.body.appendChild(ghost)
      const fade = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' })
      fade.onfinish = fade.oncancel = () => ghost.remove()
    })
  }

  render() {
    const Tag = (this.props.as ?? 'div') as 'div'
    return (
      <Tag ref={this.ref as React.RefObject<HTMLDivElement>} className={this.props.className}>
        {this.props.children}
      </Tag>
    )
  }
}
