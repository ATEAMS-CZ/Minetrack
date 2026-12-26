const RESIZE_DELAY_MILLIS = 200

// Calls onChange with the new width once the element has not been resized for some duration of time
// This prevents burning CPU time for multiple, rapid resize events
export function observeWidth (element: HTMLElement, onChange: (width: number) => void): () => void {
  let width = element.clientWidth
  let timeout: ReturnType<typeof setTimeout> | undefined

  const observer = new ResizeObserver(() => {
    clearTimeout(timeout)

    timeout = setTimeout(() => {
      if (element.clientWidth > 0 && element.clientWidth !== width) {
        width = element.clientWidth
        onChange(width)
      }
    }, RESIZE_DELAY_MILLIS)
  })

  observer.observe(element)

  return () => {
    observer.disconnect()
    clearTimeout(timeout)
  }
}
