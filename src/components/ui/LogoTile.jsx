import Logo from './Logo.jsx';

// White rounded tile that gives the logo's cut-out bolt a white background.
// size: md (4.5 rem tile) | lg (10 rem tile, splash)
export default function LogoTile({ size = 'md', alt = '', className = '' }) {
  return (
    <span className={['logo-tile', `logo-tile--${size}`, className].filter(Boolean).join(' ')}>
      <Logo size={size === 'lg' ? 'lg' : 'md'} alt={alt} />
    </span>
  );
}
