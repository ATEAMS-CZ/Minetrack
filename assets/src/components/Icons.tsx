import type { ReactNode } from 'react'

interface IconProps {
  size?: number
}

function Icon ({ size = 18, children }: IconProps & { children: ReactNode }) {
  return (
    <svg className='icon' width={size} height={size} viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden='true'>
      {children}
    </svg>
  )
}

export function SortIcon () {
  return <Icon><path d='M6 4v15M2.5 15.5L6 19l3.5-3.5M13 5h9M13 11h6M13 17h3' /></Icon>
}

export function ControlsIcon () {
  return (
    <Icon>
      <path d='M3 7h9M18 7h3M3 17h3M12 17h9' />
      <circle cx='15' cy='7' r='2.5' />
      <circle cx='9' cy='17' r='2.5' />
    </Icon>
  )
}

// Filled by the css of the element containing it
export function StarIcon ({ size = 16 }: IconProps) {
  return <Icon size={size}><path strokeLinejoin='round' d='M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1-4.5-4.3 6.1-.8z' /></Icon>
}
