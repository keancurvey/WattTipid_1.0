// Maps the codes from lib/validate.js and the store to keys of the `auth` namespace.
const FORMAT_KEY = { email: 'emailFormat', phone: 'phoneFormat', code: 'codeFormat' };

export function fieldErrorKey(field, code) {
  if (code === 'required') return 'required';
  if (code === 'format') return FORMAT_KEY[field] ?? 'required';
  if (code === 'weak') return 'passwordWeak';
  if (code === 'taken') return 'emailTaken';
  return 'required';
}
export const fieldErrors = (t, codes) => Object.fromEntries(Object.entries(codes).map(([field, code]) => [field, t(`errors.${fieldErrorKey(field, code)}`)]));

// A store error that is not about one field: the key of the message to show above the form.
export function formErrorKey(error) {
  switch (error?.code) {
    case 'invalid_credentials': return 'credentials';
    case 'locked': return 'locked';
    case 'invalid_code': return 'invalidCode';
    default: return 'generic';
  }
}
export const ALL_ERROR_KEYS = ['required', 'emailFormat', 'phoneFormat', 'codeFormat', 'passwordWeak', 'emailTaken', 'invalidCode', 'credentials', 'locked', 'generic'];
