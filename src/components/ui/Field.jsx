import { useId } from 'react';
import { CircleAlert } from 'lucide-react';

// Label, hint and error wiring shared by Field and Select. The error has an icon and text, never colour alone.
export function FieldFrame({ label, hint, error, id: idProp, className = '', children }) {
  const auto = useId();
  const id = idProp ?? auto;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={['field', className].filter(Boolean).join(' ')}>
      <label className="field__label" htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p className="field__hint" id={hintId}>{hint}</p>}
      {error && (
        <p className="field__error" id={errorId} role="alert">
          <CircleAlert aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export default function Field({ label, hint, error, id, className, ...inputProps }) {
  return (
    <FieldFrame label={label} hint={hint} error={error} id={id} className={className}>
      {(aria) => <input className="field__control" {...aria} {...inputProps} />}
    </FieldFrame>
  );
}
