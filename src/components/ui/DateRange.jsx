import Field from './Field.jsx';
import './dateRange.css';

// A period of two dates (From, To). It only shows the fields and their errors; the screen holds the values and checks them
// (lib/usage.js checkRange). fromKey and toKey are 'YYYY-MM-DD'; errorText(code, field) gives the message for an error code.
export default function DateRange({ legend, fromLabel, toLabel, fromKey, toKey, onChange, errors = {}, errorText, min, max, idPrefix }) {
  return (
    <fieldset className="date-range">
      <legend className="date-range__legend">{legend}</legend>
      <Field
        id={`${idPrefix}-from`} type="date" label={fromLabel} value={fromKey} min={min} max={max}
        error={errors.from ? errorText(errors.from, 'from') : undefined}
        onChange={(e) => onChange({ fromKey: e.target.value, toKey })}
      />
      <Field
        id={`${idPrefix}-to`} type="date" label={toLabel} value={toKey} min={min} max={max}
        error={errors.to ? errorText(errors.to, 'to') : undefined}
        onChange={(e) => onChange({ fromKey, toKey: e.target.value })}
      />
    </fieldset>
  );
}
