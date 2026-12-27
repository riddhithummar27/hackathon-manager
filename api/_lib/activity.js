import { getUserDisplayName } from './supabase.js';

export async function logActivity(supabase, { hackathonId, user, action, summary, metadata = {} }) {
  try {
    const actorName = getUserDisplayName(user);
    const { error } = await supabase.from('hackathon_activity').insert({
      hackathon_id: hackathonId,
      actor_id: user.id,
      actor_email: (user.email || '').toLowerCase(),
      action,
      summary,
      metadata: { ...metadata, actor_name: actorName },
    });
    if (error && !isMissingActivityTable(error)) {
      console.error('[activity] insert failed:', error.message);
    }
    await supabase
      .from('hackathons')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', hackathonId);
  } catch (err) {
    console.error('[activity] unexpected error:', err);
  }
}

export async function getActivity(supabase, hackathonId, limit = 25) {
  try {
    const { data, error } = await supabase
      .from('hackathon_activity')
      .select('id,action,summary,actor_email,metadata,created_at')
      .eq('hackathon_id', hackathonId)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) {
      if (!isMissingActivityTable(error)) {
        console.error('[activity] query failed:', error.message);
      }
      return [];
    }
    return data || [];
  } catch {
    return [];
  }
}

function isMissingActivityTable(error) {
  return (
    error?.code === '42P01' ||
    error?.code === 'PGRST205' ||
    String(error?.message || '').toLowerCase().includes('hackathon_activity')
  );
}
