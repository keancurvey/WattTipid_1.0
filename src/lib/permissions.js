// The one place where roles map to capabilities, landing, route guards and gear actions.
// Spec D1 and Section 3: an owner reads only their own establishment; the admin reads every pilot establishment.
export const ROLES = ['owner', 'admin'];

const CAPABILITIES = {
  owner: ['read_own_establishment', 'edit_own_settings', 'patch_own_alerts', 'pair_own_unit', 'export_own'],
  admin: ['read_all_establishments', 'label_events', 'manage_models', 'export_dataset'],
};
export const can = (role, capability) => Boolean(CAPABILITIES[role]?.includes(capability));

// Row Level Security in miniature: may this session read data of this establishment?
export function canReadEstablishment(session, establishment) {
  if (!session || !establishment) return false;
  if (session.role === 'admin') return true;
  return session.role === 'owner' && establishment.ownerId === session.userId;
}

// Which establishment a scenario acts on. An owner can only act on their own; the admin chooses (default Kainan ni Marites).
export function scenarioTarget({ session, requestedId, focusId, establishments, role }) {
  const effectiveRole = session?.role ?? role ?? null;
  const exists = (id) => establishments.some((e) => e.id === id);
  if (effectiveRole === 'owner' && session) {
    return establishments.find((e) => e.ownerId === session.userId)?.id ?? null;
  }
  const wanted = requestedId ?? focusId;
  return exists(wanted) ? wanted : null;
}

// Gear sections per screen (PLAN.md Section 7). The panel renders only what a screen or the registry provides for these.
// Screens that do not exist yet are listed so later prompts only add registrations.
const OWNER_SECTIONS = ['scenarios', 'unit', 'timing', 'connection', 'switch', 'reset'];
const ADMIN_SECTIONS = ['scenarios', 'unit', 'retrain', 'timing', 'connection', 'switch', 'reset'];
const SCREEN_SECTIONS = {
  splash: ['splash', 'reset'],
  signin: ['fill', 'reset'],
  signup: ['fill', 'reset'],
  forgot: ['fill', 'reset'],
  consent: ['fill', 'reset'],
  setup: ['fill', 'reset'],
  pairing: ['fill', 'reset'],
  owner: OWNER_SECTIONS,
  ownerAlert: ['fill', ...OWNER_SECTIONS],
  ownerSettings: ['fill', ...OWNER_SECTIONS],
  adminLabels: ['fill', ...ADMIN_SECTIONS],
  admin: ADMIN_SECTIONS,
};
export function gearSections({ screen, role }) {
  if (screen === 'owner' || screen === 'admin') return role === 'admin' ? ADMIN_SECTIONS : OWNER_SECTIONS;
  return SCREEN_SECTIONS[screen] ?? ['reset'];
}

// ---------- landing and route guards (spec D1; PLAN.md Prompt 3) ----------
// Every visitor is in exactly one area at any time, and may only open routes of that area:
//   signed out                       -> public   (sign in, sign up, forgot password)
//   admin                            -> admin
//   owner, consent not accepted      -> consent
//   owner, no finished establishment -> setup
//   owner, finished establishment    -> owner  (the pairing wizard is part of it: it can be reopened any time)
export function areaFor({ session, hasConsent, hasEstablishment }) {
  if (!session) return 'public';
  if (session.role === 'admin') return 'admin';
  if (!hasConsent) return 'consent';
  if (!hasEstablishment) return 'setup';
  return 'owner';
}
const LANDING = { public: '/signin', admin: '/admin/overview', consent: '/consent', setup: '/setup', owner: '/owner/home' };
export const landingPath = (visitor) => LANDING[areaFor(visitor)];

// Which area a URL belongs to. Anything unknown counts as public, so a stray URL ends up at the landing screen.
export function areaOfPath(pathname) {
  if (pathname === '/owner' || pathname.startsWith('/owner/')) return 'owner';
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  if (pathname === '/consent') return 'consent';
  if (pathname === '/setup') return 'setup';
  if (pathname === '/pairing') return 'owner';
  return 'public';
}
// Where to send the visitor from this URL, or null when they may stay.
// An owner who has just saved the setup is still on /setup: the next step is pairing the unit, not Home.
export function guardRedirect(pathname, visitor) {
  const area = areaFor(visitor);
  if (areaOfPath(pathname) === area) return null;
  if (pathname === '/setup' && area === 'owner' && !visitor.hasUnit) return '/pairing';
  return landingPath(visitor);
}

// Which gear screen a URL is (the gear's actions per screen are listed in SCREEN_SECTIONS below).
export function gearScreenOfPath(pathname) {
  if (/^\/owner\/alerts\/[^/]+/.test(pathname)) return 'ownerAlert';
  if (pathname === '/owner/settings') return 'ownerSettings';
  if (pathname === '/admin/event-labels') return 'adminLabels';
  if (pathname.startsWith('/owner')) return 'owner';
  if (pathname.startsWith('/admin')) return 'admin';
  const first = pathname.split('/')[1];
  return { signup: 'signup', forgot: 'forgot', consent: 'consent', setup: 'setup', pairing: 'pairing' }[first] ?? 'signin';
}

// The accounts the gear can fill in or switch to (PLAN.md Section 7). Names and role lines come from the store; this only
// says which ones and in which order.
export const GEAR_ACCOUNTS = [
  { userId: 'u-owner-1', key: 'marites' },
  { userId: 'u-owner-7', key: 'lilibeth' },
  { userId: 'u-owner-5', key: 'benigno' },
  { userId: 'u-admin-1', key: 'leonora' },
  { userId: 'u-admin-2', key: 'gerardo' },
];
