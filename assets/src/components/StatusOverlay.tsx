import LOGO from '../../images/logo.svg?no-inline'

interface StatusOverlayProps {
  caption: string
}

export function StatusOverlay ({ caption }: StatusOverlayProps) {
  return (
    <div id='status-overlay'>
      <img className='logo' src={LOGO} alt='' />
      <h1>Minetrack</h1>
      <p role='status'>{caption}</p>
    </div>
  )
}
