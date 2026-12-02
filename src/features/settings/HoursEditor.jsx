import { useTranslation } from 'react-i18next';
import Field from '../../components/ui/Field.jsx';
import Toggle from '../../components/ui/Toggle.jsx';
import '../setup/setup.css';

const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
// The weekday names come from Intl in the current language (5 Jan 2026 is a Monday).
const dayName = (d, lng) => new Intl.DateTimeFormat(lng === 'fil' ? 'fil-PH' : 'en-PH', { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + d));

// Operating hours for each weekday: a switch for open or closed and the two times (the same look as the setup form).
// value: { 0..6: { on, open, close } }; errors: { hours, hours<d> } already turned into text.
export default function HoursEditor({ value, onChange, errors = {} }) {
  const { t, i18n } = useTranslation('setup');
  const lng = i18n.language;
  const setDay = (d, patch) => onChange({ ...value, [d]: { ...value[d], ...patch } });
  return (
    <fieldset className="setup__hours" aria-describedby="settings-hours-intro">
      <legend className="setup__legend">{t('hours.title')}</legend>
      <p id="settings-hours-intro" className="setup__intro">{t('hours.intro')}</p>
      {errors.hours && <p className="field__error" role="alert"><span>{errors.hours}</span></p>}
      <ul className="setup__days">
        {WEEK.map((d) => {
          const day = value[d];
          return (
            <li key={d} className="setup__day">
              <Toggle label={dayName(d, lng)} hint={day.on ? t('hours.open') : t('hours.closed')} checked={day.on} onChange={(on) => setDay(d, { on })} />
              {day.on && (
                <div className="setup__times">
                  <Field label={t('hours.opens')} type="time" value={day.open} onChange={(e) => setDay(d, { open: e.target.value })} error={errors[`hours${d}`]} />
                  <Field label={t('hours.closes')} type="time" value={day.close} onChange={(e) => setDay(d, { close: e.target.value })} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
