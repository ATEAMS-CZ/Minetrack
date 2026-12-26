import LOGO from '../../images/logo.svg?no-inline'

interface StatusOverlayProps {
  caption: string
}

export function StatusOverlay ({ caption }: StatusOverlayProps) {
  return (
    <div id='status-overlay'>
      <img className='logo-image' src={LOGO} alt='' />
      <h1 className='logo-text'>Minetrack</h1>
      <div id='status-text' role='status'>{caption}</div>
    </div>
  )
}
