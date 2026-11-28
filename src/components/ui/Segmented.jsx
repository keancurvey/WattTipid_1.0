import { useId } from 'react';

// Radio buttons drawn as one control, so arrow keys and focus work natively.
// options: [{ value, label, ariaLabel? }]
export default function Segmented({ options, value, onChange, label, name, className = '' }) {
  const auto = useId();
  const group = name ?? auto;
  return (
    <fieldset className={['segmented', className].filter(Boolean).join(' ')}>
      <legend className="visually-hidden">{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="segmented__option">
          <input
            type="radio"
            className="segmented__input"
            name={group}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
            aria-label={o.ariaLabel}
          />
          <span className="segmented__label">{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}
