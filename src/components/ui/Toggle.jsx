// A switch built on a real checkbox, so keyboard and screen readers work without extra code.
export default function Toggle({ label, hint, checked, onChange, disabled = false, className = '' }) {
  return (
    <label className={['toggle', disabled && 'toggle--disabled', className].filter(Boolean).join(' ')}>
      <span className="toggle__text">
        <span className="toggle__label">{label}</span>
        {hint && <span className="toggle__hint">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="toggle__input"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle__track" aria-hidden="true">
        <span className="toggle__knob" />
      </span>
    </label>
  );
}
