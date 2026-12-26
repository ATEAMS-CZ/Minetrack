import { memo } from 'react'

export const Footer = memo(function Footer () {
  return (
    <footer id='footer'>
      <span className='icon-code' aria-hidden='true' /> Powered by open source software - <a href='https://github.com/Cryptkeeper/Minetrack'>make it your own!</a>
    </footer>
  )
})
