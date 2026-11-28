// Loading placeholder shapes. Mark the loading region with aria-busy on its parent.
// variant: line | block | circle
export default function Skeleton({ variant = 'line', lines = 1, className = '' }) {
  if (variant === 'line' && lines > 1) {
    return (
      <div className={['skeleton-stack', className].filter(Boolean).join(' ')} aria-hidden="true">
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className="skeleton skeleton--line" />
        ))}
      </div>
    );
  }
  return <span className={['skeleton', `skeleton--${variant}`, className].filter(Boolean).join(' ')} aria-hidden="true" />;
}
