import type { KeyboardEvent } from 'react'

interface FavoriteIconProps {
  isFavorite: boolean
  onClick?: () => void
  label?: string
}

function handleKeyDown (event: KeyboardEvent<HTMLElement>) {
  if (event.key === 'Enter' || event.key === ' ') {
    // Prevent the space key from scrolling the page
    event.preventDefault()

    // A held down key would otherwise toggle repeatedly
    if (!event.repeat) {
      event.currentTarget.click()
    }
  }
}

// Without onClick this is only a decoration, used by the graph tooltip
export function FavoriteIcon ({ isFavorite, onClick, label = 'Favorite' }: FavoriteIconProps) {
  const className = isFavorite ? 'icon-star server-is-favorite' : 'icon-star-o server-is-not-favorite'

  if (!onClick) {
    return <span className={className} aria-hidden='true' />
  }

  return (
    <span
      className={className}
      role='button'
      tabIndex={0}
      aria-label={label}
      aria-pressed={isFavorite}
      onClick={onClick}
      onKeyDown={handleKeyDown}
    />
  )
}
