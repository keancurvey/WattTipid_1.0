// A drawn avatar: initials on a soft tint with a brand-gradient ring. No photographs.
function initials(name) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : '';
  return (first + last).toUpperCase();
}

// size: sm | md | lg
export default function Avatar({ name, size = 'md', className = '' }) {
  return (
    <span className={['avatar', `avatar--${size}`, className].filter(Boolean).join(' ')} role="img" aria-label={name}>
      <span className="avatar__initials" aria-hidden="true">{initials(name)}</span>
    </span>
  );
}
