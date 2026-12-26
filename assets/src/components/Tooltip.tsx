import { createContext, useContext, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'

interface TooltipOptions {
  // Position on the page the tooltip belongs to
  x: number
  y: number
  // Distance from the position, offsetX is mirrored when there is not enough space on the right
  offsetX: number
  offsetY: number
  content: ReactNode
}

interface TooltipControls {
  show: (options: TooltipOptions) => void
  hide: () => void
}

interface TooltipStore {
  getSnapshot: () => TooltipOptions | null
  subscribe: (listener: () => void) => () => void
  controls: TooltipControls
}

const TooltipContext = createContext<TooltipControls | null>(null)

// Kept outside of the React state, only TooltipView subscribes to it
// Moving the cursor over a graph would otherwise re-render the entire app
function createTooltipStore (): TooltipStore {
  const listeners = new Set<() => void>()

  let tooltip: TooltipOptions | null = null

  const set = (value: TooltipOptions | null) => {
    if (tooltip !== value) {
      tooltip = value
      listeners.forEach(listener => listener())
    }
  }

  return {
    getSnapshot: () => tooltip,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    controls: {
      show: set,
      hide: () => set(null)
    }
  }
}

const getServerSnapshot = () => null

function TooltipView ({ store }: { store: TooltipStore }) {
  const tooltip = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot)
  const ref = useRef<HTMLDivElement>(null)

  // The position depends on the rendered width, so it is assigned after rendering but before painting
  useLayoutEffect(() => {
    const element = ref.current

    if (!tooltip || !element) {
      return
    }

    const tooltipWidth = element.offsetWidth

    const { y, offsetY } = tooltip
    let { x, offsetX } = tooltip

    // Prevent the element from overflowing the page width
    // 1.2 is a magic number used to pad the offset to ensure the tooltip
    // never gets close or surpasses the page's X width
    if (x + offsetX + (tooltipWidth * 1.2) > window.innerWidth) {
      x -= tooltipWidth
      offsetX *= -1
    }

    element.style.top = `${y + offsetY}px`
    element.style.left = `${x + offsetX}px`
  }, [tooltip])

  return (
    <div id='tooltip' ref={ref} style={{ display: tooltip ? 'block' : 'none' }}>
      {tooltip?.content}
    </div>
  )
}

export function TooltipProvider ({ children }: { children: ReactNode }) {
  const [store] = useState(createTooltipStore)

  return (
    <TooltipContext value={store.controls}>
      <TooltipView store={store} />
      {children}
    </TooltipContext>
  )
}

// Returns { show, hide }, the object and both functions never change
export function useTooltip (): TooltipControls {
  const controls = useContext(TooltipContext)

  if (!controls) {
    throw new Error('useTooltip requires a TooltipProvider')
  }

  return controls
}
