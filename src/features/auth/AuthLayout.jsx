import Card from '../../components/ui/Card.jsx';
import Logo from '../../components/ui/Logo.jsx';
import LanguageToggle from '../../components/layout/LanguageToggle.jsx';
import './auth.css';

// The branded frame of the signed-out screens: logo, title, intro, then the form.
// logo: lg (sign in) | md. wide: the consent text needs more room.
export default function AuthLayout({ title, intro, appName, logo = 'md', wide = false, hideLanguage = false, children }) {
  return (
    <div className="auth">
      {!hideLanguage && <div className={`auth__lang ${wide ? 'auth__lang--wide' : ''}`}><LanguageToggle /></div>}
      <Card padding="lg" className={`auth__card ${wide ? 'auth__card--wide' : ''}`}>
        <header className="auth__header">
          <Logo size={logo} alt={appName} />
          <h1 className="auth__title">{title}</h1>
          {intro && <p className="auth__intro">{intro}</p>}
        </header>
        {children}
      </Card>
    </div>
  );
}
