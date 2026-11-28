import { ChevronDown } from 'lucide-react';
import { FieldFrame } from './Field.jsx';

// options: [{ value, label }]
export default function Select({ label, hint, error, id, className, options, ...selectProps }) {
  return (
    <FieldFrame label={label} hint={hint} error={error} id={id} className={className}>
      {(aria) => (
        <div className="field__select">
          <select className="field__control" {...aria} {...selectProps}>
            {options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <ChevronDown className="field__chevron" aria-hidden="true" />
        </div>
      )}
    </FieldFrame>
  );
}
