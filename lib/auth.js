const { supabaseAdmin } = require('./supabase');
function getAuthToken(req) {
  const value = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(value);
  return match ? match[1].trim() : null;
}
async function getUserFromToken(token) {
  if (!token) return { user: null, error: 'No token provided' };
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user) return { user: null, error: 'Invalid or expired session' };
  return { user: data.user, error: null };
}
async function getProfile(userId) {
  const { data, error } = await supabaseAdmin.from('profiles').select('*').eq('id', userId).single();
  if (error) return { profile: null, error: error.message };
  return { profile: data, error: null };
}
async function requireUser(req) {
  const token = getAuthToken(req);
  const { user, error: authError } = await getUserFromToken(token);
  if (authError || !user) return { status: 401, error: 'Unauthorized', user: null, profile: null };
  const { profile, error: profileError } = await getProfile(user.id);
  if (profileError || !profile) return { status: 403, error: 'Account profile is unavailable', user, profile: null };
  if (profile.status !== 'active') return { status: 403, error: 'Account is not active', user, profile };
  return { status: 200, error: null, user, profile, token };
}
async function requireAdmin(req) {
  const result = await requireUser(req);
  if (result.error) return result;
  if (result.profile.role !== 'admin') return { status: 403, error: 'Admin only', user: result.user, profile: result.profile };
  return result;
}
module.exports = { getAuthToken, getUserFromToken, getProfile, requireUser, requireAdmin };
