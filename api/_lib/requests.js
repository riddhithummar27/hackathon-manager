export async function getPendingAdminRequests(supabase, user) {
  const [{ data: ownedHackathons, error: hackErr }, { data: ownedTeams, error: teamErr }] =
    await Promise.all([
      supabase.from('hackathons').select('id,name,join_code').eq('user_id', user.id),
      supabase.from('teams').select('id,name,join_code').eq('owner_id', user.id),
    ]);

  if (hackErr) throw hackErr;
  if (teamErr) throw teamErr;

  const hackList = ownedHackathons || [];
  const teamList = ownedTeams || [];
  const hackMap = new Map(hackList.map((h) => [h.id, h]));
  const teamMap = new Map(teamList.map((t) => [t.id, t]));
  const hackIds = hackList.map((h) => h.id);
  const teamIds = teamList.map((t) => t.id);

  const [
    { data: pendingHackMembers, error: phErr },
    { data: pendingTeamMembers, error: ptErr },
    { data: linksByHack },
    { data: linksByTeam },
  ] = await Promise.all([
    hackIds.length
      ? supabase
          .from('hackathon_members')
          .select('hackathon_id,email,name,role,status,created_at')
          .in('hackathon_id', hackIds)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    teamIds.length
      ? supabase
          .from('team_members')
          .select('team_id,email,name,role,status,created_at')
          .in('team_id', teamIds)
          .eq('status', 'pending')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    hackIds.length
      ? supabase
          .from('team_hackathons')
          .select('hackathon_id,team_id,teams(id,name)')
          .in('hackathon_id', hackIds)
      : Promise.resolve({ data: [] }),
    teamIds.length
      ? supabase
          .from('team_hackathons')
          .select('team_id,hackathon_id,hackathons(id,name)')
          .in('team_id', teamIds)
      : Promise.resolve({ data: [] }),
  ]);

  if (phErr) throw phErr;
  if (ptErr) throw ptErr;

  const teamsPerHack = new Map();
  for (const row of linksByHack || []) {
    if (!row.teams) continue;
    const arr = teamsPerHack.get(row.hackathon_id) || [];
    if (!arr.some((item) => item.id === row.teams.id)) {
      arr.push({ id: row.teams.id, name: row.teams.name });
    }
    teamsPerHack.set(row.hackathon_id, arr);
  }

  const hacksPerTeam = new Map();
  for (const row of linksByTeam || []) {
    if (!row.hackathons) continue;
    const arr = hacksPerTeam.get(row.team_id) || [];
    if (!arr.some((item) => item.id === row.hackathons.id)) {
      arr.push({ id: row.hackathons.id, name: row.hackathons.name });
    }
    hacksPerTeam.set(row.team_id, arr);
  }

  const requests = [];

  for (const row of pendingHackMembers || []) {
    const hack = hackMap.get(row.hackathon_id);
    if (!hack) continue;
    const linkedTeams = teamsPerHack.get(row.hackathon_id) || [];
    requests.push({
      key: `hackathon:${row.hackathon_id}:${row.email}`,
      kind: 'hackathon',
      targetId: row.hackathon_id,
      hackathonId: row.hackathon_id,
      hackathonName: hack.name,
      hackathonNames: [hack.name],
      teamId: linkedTeams[0]?.id || '',
      teamName: linkedTeams.map((t) => t.name).join(', '),
      teamNames: linkedTeams.map((t) => t.name),
      joinCode: hack.join_code || '',
      requesterName: row.name || row.email.split('@')[0],
      requesterEmail: row.email,
      role: row.role || 'editor',
      createdAt: row.created_at,
    });
  }

  for (const row of pendingTeamMembers || []) {
    const team = teamMap.get(row.team_id);
    if (!team) continue;
    const linkedHacks = hacksPerTeam.get(row.team_id) || [];
    requests.push({
      key: `team:${row.team_id}:${row.email}`,
      kind: 'team',
      targetId: row.team_id,
      teamId: row.team_id,
      teamName: team.name,
      teamNames: [team.name],
      hackathonId: linkedHacks[0]?.id || '',
      hackathonName: linkedHacks.map((h) => h.name).join(', '),
      hackathonNames: linkedHacks.map((h) => h.name),
      joinCode: team.join_code || '',
      requesterName: row.name || row.email.split('@')[0],
      requesterEmail: row.email,
      role: row.role || 'editor',
      createdAt: row.created_at,
    });
  }

  requests.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return requests;
}
