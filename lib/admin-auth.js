// Optional admin lock. Set ADMIN_PASSWORD (env) to require a password in
// /admin. Unset = open, which is convenient for local dev. This also guards
// the whole quiz REST API — including GET, since the raw quiz JSON contains
// the correct answers and could otherwise be fetched by a player mid-game.
export function isAdminAuthed(request) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return true;
  return request.headers.get('x-admin-password') === pw;
}
