// A measured value: Roboto, tabular figures, 24 px or larger, with the unit in smaller text.
// size: md (24 px) | lg (32 px)
export default function Reading({ label, value, unit, size = 'md', className = '' }) {
  return (
    <p className={['reading', `reading--${size}`, className].filter(Boolean).join(' ')}>
      {label && <span className="reading__label">{label}</span>}
      <span className="reading__line">
        <span className="reading__value">{value}</span>
        {unit && <span className="reading__unit">{unit}</span>}
      </span>
    </p>
  );
}
