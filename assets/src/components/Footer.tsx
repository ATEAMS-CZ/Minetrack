import { memo } from 'react'

export const Footer = memo(function Footer () {
  return (
    <footer>
      <span>Maintained by <a href='https://vladimirurik.com'>Vladimir Urik</a></span>
      <span>Powered by <a href='https://github.com/Cryptkeeper/Minetrack'>Minetrack</a></span>
    </footer>
  )
})
