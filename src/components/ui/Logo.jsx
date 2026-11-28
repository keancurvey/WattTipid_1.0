// logo.png is used unchanged. Its white bolt is a cut-out: use it directly on white surfaces only,
// and inside LogoTile on the tinted page and on blue surfaces.
// size: sm (2 rem) | md (3.25 rem) | lg (7.5 rem). alt is empty when the name is written next to it.
export default function Logo({ size = 'sm', alt = '', className = '' }) {
  return (
    <img
      className={['logo', `logo--${size}`, className].filter(Boolean).join(' ')}
      src={`${import.meta.env.BASE_URL}logo.png`}
      alt={alt}
      width="512"
      height="512"
      decoding="async"
    />
  );
}
