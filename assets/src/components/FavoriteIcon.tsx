import { StarIcon } from './Icons.tsx'

interface FavoriteIconProps {
  isFavorite: boolean
  onClick?: () => void
  label?: string
}

// Without onClick this is only a decoration, used by the graph tooltip
export function FavoriteIcon ({ isFavorite, onClick, label = 'Favorite' }: FavoriteIconProps) {
  const className = isFavorite ? 'favorite is-favorite' : 'favorite'

  if (!onClick) {
    return <span className={className}><StarIcon size={14} /></span>
  }

  return (
    <button type='button' className={className} aria-label={label} aria-pressed={isFavorite} onClick={onClick}>
      <StarIcon />
    </button>
  )
}
