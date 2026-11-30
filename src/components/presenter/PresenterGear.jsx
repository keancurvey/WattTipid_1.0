import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Settings, X } from 'lucide-react';
import Button from '../ui/Button.jsx';
import Segmented from '../ui/Segmented.jsx';
import Select from '../ui/Select.jsx';
import { useToast } from '../ui/Toast.jsx';
import { GEAR_ACCOUNTS, gearScreenOfPath, gearSections, landingPath, scenarioTarget } from '../../lib/permissions.js';
import { visitorOf } from '../../store/selectors.js';
import { SCENARIOS, runInstant, scenarioById, startScenario, unavailableReason } from '../../sim/scenarios.js';
import { useApp, useSelector } from '../../store/StoreProvider.jsx';
import { usePresenter } from './PresenterContext.jsx';
import './presenter.css';

// The presenter gear (PLAN.md Section 7): a small, quiet button on every screen that opens a labelled dialog with the
// controls for the scenarios and the unit. It is the only place scenarios are triggered; no screen has a demo button.
export default function PresenterGear() {
  const { t } = useTranslation('presenter');
  const toast = useToast();
  const app = useApp();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { entries, screenOverride } = usePresenter();
  const titleId = useId();
  const dialogRef = useRef(null);
  const gearRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(null); // { kind: 'run' | 'reset', id? }

  const run = useSelector((s) => s.run);
  const prefs = useSelector((s) => s.prefs);
  const session = useSelector((s) => s.session);
  const establishments = useSelector((s) => s.establishments);
  const users = useSelector((s) => s.users);
  const devices = useSelector((s) => s.devices);

  // The role is the signed-in account's; the screen comes from the URL (lib/permissions.js).
  const role = session?.role ?? (pathname.startsWith('/admin') ? 'admin' : 'owner');
  const screen = screenOverride ?? gearScreenOfPath(pathname);
  const sections = gearSections({ screen, role });

  const estId = establishments ? scenarioTarget({ session, focusId: prefs?.focusEstablishmentId, establishments, role }) : null;
  const estName = establishments?.find((e) => e.id === estId)?.name ?? '';

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    setPending(null);
    gearRef.current?.focus();
  };
  const registered = (section) => Object.values(entries).flatMap((e) => e.actions).filter((a) => a.section === section);

  const nameOf = (id) => t(scenarioById(id).labelKey);
  const reasonText = (id) => {
    const reason = estId && devices ? unavailableReason(app.store.getState(), id, estId) : null;
    return reason ? t(`unavailable.${reason}`) : null;
  };

  const onScenario = (item) => {
    if (item.kind === 'run') {
      setPending({ kind: 'run', id: item.id });
      return;
    }
    const result = runInstant(app.store, item.id, estId);
    if (!result.ok) toast.show(t('toast.unavailable', { name: nameOf(item.id), reason: t(`unavailable.${result.reason}`) }), 'info');
    else toast.show(t('toast.instant', { name: nameOf(item.id) }), 'normal');
    close();
  };
  const confirm = async () => {
    if (pending.kind === 'run') {
      const result = startScenario({ store: app.store, engine: app.engine, id: pending.id, estId });
      if (result.ok) toast.show(t('toast.started', { name: nameOf(pending.id) }), 'info');
      close();
    } else {
      await app.reset();
      toast.show(t('toast.reset'), 'normal');
      close();
      navigate('/signin', { replace: true });
    }
  };

  const switchTo = (userId) => {
    app.store.setSession(userId);
    close();
    navigate(landingPath(visitorOf(app.store.getState())), { replace: true });
  };

  const toggleState = (id) => {
    const d = devices?.find((x) => x.establishmentId === estId);
    if (id === 'unit.weakWifi') return d?.wifi === 'weak';
    if (id === 'unit.cardMissing') return d?.sd === 'missing';
    return null;
  };
  const scenarioList = (section) => SCENARIOS.filter((s) => s.section === section);

  const renderScenarioButton = (item) => {
    const reason = reasonText(item.id);
    const on = toggleState(item.id);
    return (
      <li key={item.id}>
        <button type="button" className="gear-item" disabled={Boolean(reason)} onClick={() => onScenario(item)}>
          <span className="gear-item__label">{nameOf(item.id)}</span>
          {on !== null && <span className="gear-item__state">{on ? t('state.on') : t('state.off')}</span>}
          {reason && <span className="gear-item__note">{reason}</span>}
        </button>
      </li>
    );
  };

  const section = (id, children) => (
    <section key={id} className="gear-section" aria-labelledby={`${titleId}-${id}`}>
      <h3 id={`${titleId}-${id}`} className="gear-section__title">{t(`section.${id}`)}</h3>
      {children}
    </section>
  );

  const body = [];
  for (const id of sections) {
    if (id === 'splash' || id === 'fill') {
      const list = registered(id);
      if (list.length) {
        body.push(section(id, (
          <ul className="gear-list">
            {list.map((a) => (
              <li key={a.id}>
                <button type="button" className="gear-item" disabled={a.disabled} onClick={() => { a.onSelect(); close(); }}>
                  <span className="gear-item__label">{a.label}</span>
                </button>
              </li>
            ))}
          </ul>
        )));
      }
    } else if (id === 'scenarios' || id === 'unit' || id === 'retrain') {
      const list = scenarioList(id);
      if (list.length) {
        body.push(section(id, (
          <>
            {id === 'scenarios' && (role === 'admin' ? (
              <Select
                label={t('actsOn')}
                value={estId ?? ''}
                onChange={(e) => app.store.setFocus(e.target.value)}
                options={(establishments ?? []).map((e) => ({ value: e.id, label: e.name }))}
              />
            ) : (
              <p className="gear-acts"><span>{t('actsOn')}:</span> <strong>{estName}</strong></p>
            ))}
            <ul className="gear-list">{list.map(renderScenarioButton)}</ul>
          </>
        )));
      }
    } else if (id === 'timing') {
      body.push(section(id, (
        <Segmented
          label={t('timing.label')} value={prefs?.timing} onChange={(v) => app.store.setTiming(v)}
          options={[{ value: 'quick', label: t('timing.quick') }, { value: 'realistic', label: t('timing.realistic') }]}
        />
      )));
    } else if (id === 'connection') {
      body.push(section(id, (
        <Segmented
          label={t('connection.label')} value={prefs?.connection} onChange={(v) => app.store.setConnection(v)}
          options={[{ value: 'online', label: t('connection.online') }, { value: 'offline', label: t('connection.offline') }]}
        />
      )));
    } else if (id === 'switch') {
      // Signs out and signs in as the chosen account, without a password. A run that is going keeps going.
      const accounts = GEAR_ACCOUNTS.map((a) => ({ ...a, user: users?.find((u) => u.id === a.userId) })).filter((a) => a.user);
      body.push(section(id, (
        <ul className="gear-list">
          {accounts.map(({ key, userId, user }) => {
            const current = session?.userId === userId;
            return (
              <li key={userId}>
                <button type="button" className="gear-item" disabled={current} onClick={() => switchTo(userId)} aria-label={current ? `${t(`account.${key}`)}, ${t('current')}` : t('switchTo', { who: t(`account.${key}`) })}>
                  <span className="gear-item__label">{t(`account.${key}`)}</span>
                  {current && <span className="gear-item__state">{t('current')}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )));
    } else if (id === 'reset') {
      body.push(section(id, (
        <Button variant="ghost" fullWidth onClick={() => setPending({ kind: 'reset' })}>{t('section.reset')}</Button>
      )));
    }
  }

  const runSteps = run ? { done: run.steps.filter((s) => s.done).length, total: run.steps.length } : null;

  return (
    <>
      <button
        ref={gearRef} type="button" className="gear" aria-label={t('gear.name')} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Settings aria-hidden="true" />
      </button>
      <dialog
        ref={dialogRef} className="gear-panel" aria-labelledby={titleId}
        onClose={() => { setOpen(false); setPending(null); }}
        onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      >
        {open && (
          <div className="gear-panel__inner">
            <header className="gear-panel__header">
              <h2 id={titleId} className="gear-panel__title">{t('gear.title')}</h2>
              <button type="button" className="gear-panel__close" onClick={close} aria-label={t('common:actions.close')}><X aria-hidden="true" /></button>
            </header>
            {run && (
              <p className="gear-running" role="status">
                {t('running', { name: t(run.labelKey) })} <span className="gear-running__step">{t('step', runSteps)}</span>
              </p>
            )}
            <div className="gear-panel__body">{body}</div>
            {pending && (
              <div className="gear-confirm" role="group" aria-label={pending.kind === 'run' ? t('confirm.startTitle', { name: nameOf(pending.id) }) : t('confirm.resetTitle')}>
                <p className="gear-confirm__title">{pending.kind === 'run' ? t('confirm.startTitle', { name: nameOf(pending.id) }) : t('confirm.resetTitle')}</p>
                <p className="gear-confirm__note">{pending.kind === 'run' ? (run ? t('confirm.startNote') : '') : t('confirm.resetNote')}</p>
                <div className="gear-confirm__actions">
                  <Button variant={pending.kind === 'reset' ? 'danger' : 'primary'} onClick={confirm}>{pending.kind === 'run' ? t('confirm.start') : t('confirm.reset')}</Button>
                  <Button variant="ghost" onClick={() => setPending(null)}>{t('confirm.cancel')}</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
