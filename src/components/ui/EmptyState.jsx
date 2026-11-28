import SoftArt from './SoftArt.jsx';

export default function EmptyState({ art = 'bolt', title, text, action, className = '' }) {
  return (
    <div className={['empty', className].filter(Boolean).join(' ')}>
      <SoftArt name={art} className="empty__art motion-float" />
      <h2 className="empty__title">{title}</h2>
      {text && <p className="empty__text">{text}</p>}
      {action && <div className="empty__action">{action}</div>}
    </div>
  );
}
