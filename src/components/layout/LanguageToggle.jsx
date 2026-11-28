import { useTranslation } from 'react-i18next';
import Segmented from '../ui/Segmented.jsx';

export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <Segmented
      label={t('lang.label')}
      value={i18n.language}
      onChange={(lng) => i18n.changeLanguage(lng)}
      options={[
        { value: 'en', label: t('lang.enShort'), ariaLabel: t('lang.en') },
        { value: 'fil', label: t('lang.filShort'), ariaLabel: t('lang.fil') },
      ]}
    />
  );
}
