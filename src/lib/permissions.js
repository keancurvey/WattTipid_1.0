// The one place where roles map to capabilities, landing and gear actions (PLAN.md Prompt 3 grows this file).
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
  admin: ADMIN_SECTIONS,
};
export function gearSections({ screen, role }) {
  if (screen === 'owner' || screen === 'admin') return role === 'admin' ? ADMIN_SECTIONS : OWNER_SECTIONS;
  return SCREEN_SECTIONS[screen] ?? ['reset'];
}
